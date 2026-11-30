import { useAtomValue } from "@effect/atom-react";
import { type GraphNode, type GraphView, type Session, type Source } from "@glose/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Plus, Search } from "lucide-react";
import { type KeyboardEvent, type RefObject, useEffect, useState } from "react";

import type { GraphCanvas, GraphCanvasEvents, NodeLabel } from "../graph/GraphCanvas.ts";
import {
  findNodes,
  holdsAiText,
  indexGraph,
  labelOf,
  narrowToAiText,
} from "../graph/graphIndex.ts";
import { DRAFT_NODE, newDraftId, proposedLinksOf, withDraft } from "../graph/newNote.ts";
import { useT } from "../i18n/I18n.tsx";
import { noSessionAtom, sessionAtom } from "../state/sessions.ts";
import { AiKey, SourceList } from "./GraphLists.tsx";
import { NodePanel } from "./GraphNodePanel.tsx";
import { GraphStage } from "./GraphStage.tsx";
import { NewNote } from "./NewNote.tsx";
import { Research } from "./Research.tsx";

export type Desk = { readonly kind: "new"; readonly draft: string };

export const NO_LINKS: ReadonlySet<string> = new Set();

const useDraftFields = () => {
  const [newTitle, setNewTitle] = useState("");
  const [newText, setNewText] = useState("");
  const [linked, setLinked] = useState<ReadonlySet<string>>(NO_LINKS);
  const [leafWidth, setLeafWidth] = useState(0);
  const [research, setResearch] = useState<ReadonlyMap<string, string>>(new Map());
  return {
    newTitle,
    setNewTitle,
    newText,
    setNewText,
    linked,
    setLinked,
    leafWidth,
    setLeafWidth,
    research,
    setResearch,
  };
};

type DraftFields = ReturnType<typeof useDraftFields>;

export const useGraphState = (startNew: boolean) => {
  const [canvas, setCanvas] = useState<GraphCanvas | null>(null);
  const [query, setQuery] = useState("");
  const [desk, setDesk] = useState<Desk | null>(() =>
    startNew ? { kind: "new", draft: newDraftId() } : null,
  );
  const [aiOnly, setAiOnly] = useState(false);
  const fields = useDraftFields();
  return { canvas, setCanvas, query, setQuery, desk, setDesk, aiOnly, setAiOnly, fields };
};

type GraphState = ReturnType<typeof useGraphState>;

export const useResearchSession = (desk: Desk | null, research: ReadonlyMap<string, string>) => {
  const researchId = desk?.kind === "new" ? (research.get(desk.draft) ?? null) : null;
  const session = AsyncResult.getOrElse(
    useAtomValue(researchId === null ? noSessionAtom : sessionAtom(researchId)),
    () => null,
  );
  const proposed =
    session === null ? [] : proposedLinksOf(session.entries).map((link) => link.note);
  return { session, proposed };
};

export const useFraming = (canvas: GraphCanvas | null, framing: string) => {
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the canvas is imperative: it frames the new Note, and the Notes the AI proposes to link, once they are drawn.
  useEffect(() => {
    if (canvas === null || framing === "") return undefined;
    const ids = framing.split("\n");
    const [only] = ids;
    const frame = requestAnimationFrame(() =>
      ids.length === 1 && only !== undefined ? canvas.centerOn(only) : canvas.frame(ids),
    );
    return () => cancelAnimationFrame(frame);
  }, [canvas, framing]);
};

type LookInput = {
  readonly selectedId: string | undefined;
  readonly query: string;
  readonly aiOnly: boolean;
};

export const lookOf = (view: GraphView, sources: ReadonlyArray<Source>, input: LookInput) => {
  const index = indexGraph(view, sources);
  const labels = new Map(view.nodes.map((node) => [node.id, labelOf(node, index)]));
  const selected = input.selectedId === undefined ? undefined : index.byId.get(input.selectedId);
  const found = findNodes(view, labels, input.query);
  const unwritten = view.nodes.filter(holdsAiText);
  const showAi = input.aiOnly && unwritten.length > 0;
  const shown = narrowToAiText(found, unwritten, showAi);
  const findings = found === null ? null : shown;
  return { index, labels, selected, unwritten, showAi, shown, findings };
};

type Look = ReturnType<typeof lookOf>;

const stageLabelsOf = (
  labels: ReadonlyMap<string, NodeLabel>,
  title: string,
  untitled: string,
): ReadonlyMap<string, NodeLabel> => {
  const text = title.trim();
  return new Map([...labels, [DRAFT_NODE, { text: text === "" ? untitled : text, call: null }]]);
};

export const countsOf = (view: GraphView) => {
  const notes = view.nodes.filter((node) => node.kind === "note").length;
  const sources = view.nodes.filter((node) => node.kind === "source").length;
  return { notes, sources, people: view.nodes.length - notes - sources };
};

const isNewNoteKey = (event: KeyboardEvent<HTMLDivElement>) =>
  event.key.toLowerCase() === "n" &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.altKey &&
  event.target instanceof HTMLCanvasElement;

export function GraphActions({
  findId,
  query,
  onQuery,
  findings,
  onFind,
  opener,
  onNew,
}: {
  readonly findId: string;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly findings: ReadonlyArray<GraphNode> | null;
  readonly onFind: (id: string) => void;
  readonly opener: RefObject<HTMLButtonElement | null>;
  readonly onNew: () => void;
}) {
  const t = useT();
  return (
    <>
      <form
        className="graph-find"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          const first = findings?.[0];
          if (first === undefined) return;
          onFind(first.id);
        }}
      >
        <label htmlFor={findId} className="sr-only">
          {t.graph.findLabel}
        </label>
        <Search className="graph-find__icon" aria-hidden="true" />
        <input
          id={findId}
          className="input graph-find__input"
          type="search"
          value={query}
          placeholder={t.graph.findPlaceholder}
          onChange={(event) => onQuery(event.target.value)}
        />
        <span className="graph-find__count" aria-live="polite">
          {findings === null ? "" : t.graph.found(findings.length)}
        </span>
      </form>
      <button
        ref={opener}
        type="button"
        className="button button--primary"
        aria-keyshortcuts="N"
        onClick={onNew}
      >
        <Plus size={16} aria-hidden="true" />
        {t.newNote.open}
        <kbd className="key" aria-hidden="true">
          {t.newNote.key}
        </kbd>
      </button>
    </>
  );
}

type GraphWorkProps = {
  readonly view: GraphView;
  readonly look: Look;
  readonly state: GraphState;
  readonly session: Session | null;
  readonly proposed: ReadonlyArray<string>;
  readonly events: GraphCanvasEvents;
  readonly onNew: () => void;
  readonly onClose: () => void;
  readonly onSaved: (id: string) => Promise<void>;
};

export function GraphWork(props: GraphWorkProps) {
  const { view, look, state, session, proposed, events, onNew, onClose, onSaved } = props;
  const t = useT();
  const { desk: drafting, fields, setAiOnly } = state;
  const { selected, shown, unwritten, showAi } = look;
  const counts = countsOf(view);
  const labels =
    drafting === null
      ? look.labels
      : stageLabelsOf(look.labels, fields.newTitle, t.newNote.draftNode);
  const draft =
    drafting === null ? null : { id: DRAFT_NODE, targets: proposed, linked: fields.linked };
  return (
    <div
      className={drafting === null ? "graph__work" : "graph__work graph__work--leaf"}
      onKeyDown={(event) => {
        if (isNewNoteKey(event)) {
          event.preventDefault();
          onNew();
        }
      }}
    >
      <GraphStage
        view={drafting === null ? view : withDraft(view)}
        labels={labels}
        selectedId={drafting === null ? (selected?.id ?? null) : (selected?.id ?? DRAFT_NODE)}
        matches={shown === null ? null : new Set(shown.map((node) => node.id))}
        events={events}
        canvas={state.canvas}
        onCanvas={state.setCanvas}
        covered={false}
        draft={draft}
        insetLeft={drafting === null ? 0 : fields.leafWidth}
        label={t.graph.canvasLabel(view.nodes.length, view.links.length, unwritten.length)}
      >
        <AiKey
          count={unwritten.length}
          notes={counts.notes + counts.people}
          pressed={showAi}
          onPress={() => setAiOnly(!showAi)}
        />
      </GraphStage>
      {drafting === null ? null : (
        <DraftLeaf
          draft={drafting.draft}
          fields={fields}
          session={session}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

function DraftLeaf({
  draft,
  fields,
  session,
  onClose,
  onSaved,
}: {
  readonly draft: string;
  readonly fields: DraftFields;
  readonly session: Session | null;
  readonly onClose: () => void;
  readonly onSaved: (id: string) => Promise<void>;
}) {
  const { setLeafWidth, setLinked } = fields;
  return (
    <div
      className="graph__desk graph__desk--leaf"
      ref={(desk) => {
        if (desk === null) return undefined;
        const observer = new ResizeObserver(() => setLeafWidth(desk.offsetWidth));
        observer.observe(desk);
        return () => observer.disconnect();
      }}
    >
      <NewNote
        key={draft}
        title={fields.newTitle}
        onTitle={fields.setNewTitle}
        text={fields.newText}
        onText={fields.setNewText}
        checked={fields.linked}
        onCheck={(note, on) =>
          setLinked((now) => {
            const next = new Set(now);
            if (on) next.add(note);
            else next.delete(note);
            return next;
          })
        }
        session={session}
        onClose={onClose}
        onSaved={onSaved}
      />
    </div>
  );
}

export function GraphSide({
  state,
  session,
  view,
  look,
  onShow,
  onClose,
}: {
  readonly state: GraphState;
  readonly session: Session | null;
  readonly view: GraphView;
  readonly look: Look;
  readonly onShow: (id: string) => void;
  readonly onClose: () => void;
}) {
  const { desk: drafting, fields } = state;
  const { setResearch } = fields;
  const { selected, index } = look;
  if (drafting !== null) {
    return (
      <Research
        draft={drafting.draft}
        session={session}
        title={fields.newTitle}
        text={fields.newText}
        notes={view.nodes.filter((node) => node.kind !== "source").map((node) => node.id)}
        onStarted={(draft, id) => setResearch((now) => new Map(now).set(draft, id))}
      />
    );
  }
  if (selected === undefined) {
    return <SourceList index={index} view={view} unwritten={look.unwritten} onShow={onShow} />;
  }
  return (
    <NodePanel key={selected.id} node={selected} index={index} onShow={onShow} onClose={onClose} />
  );
}
