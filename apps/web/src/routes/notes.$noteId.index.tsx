import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import {
  type GraphNode,
  type GraphView,
  linkKey,
  type Session,
  type Source,
} from "@glose/contracts";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { constVoid } from "effect/Function";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useRef, useState } from "react";

import { linkingOf, wikilinks } from "../components/GraphNodePanel.tsx";
import { NodeList } from "../components/GraphLists.tsx";
import { Research } from "../components/Research.tsx";
import { RewriteNote } from "../components/RewriteNote.tsx";
import { Page, Panel, SkeletonPanel, StorageProblem } from "../components/ui.tsx";
import { type GraphIndex, indexGraph } from "../graph/graphIndex.ts";
import { useT } from "../i18n/I18n.tsx";
import { readingListsAtom } from "../state/readingLists.ts";
import { noSessionAtom, noteResearchSessionAtom, sessionAtom } from "../state/sessions.ts";
import { graphAtom, sourcesAtom } from "../state/vault.ts";

export const Route = createFileRoute("/notes/$noteId/")({
  component: NoteSection,
  validateSearch: (search: Record<string, unknown>): { readonly extend?: true } =>
    search["extend"] === true ? { extend: true } : {},
});

function NoteSection() {
  const t = useT();
  const { noteId } = Route.useParams();
  const graph = useAtomValue(graphAtom);
  const sources = useAtomValue(sourcesAtom);
  const refresh = useAtomRefresh(graphAtom);
  const both = AsyncResult.all([graph, sources]);
  return AsyncResult.matchWithError(both, {
    onInitial: () => (
      <Page title={noteId}>
        <SkeletonPanel />
      </Page>
    ),
    onError: () => (
      <Page title={noteId}>
        <StorageProblem onRetry={refresh} />
      </Page>
    ),
    onDefect: () => (
      <Page title={noteId}>
        <StorageProblem onRetry={refresh} />
      </Page>
    ),
    onSuccess: ({ value: [view, library] }) => {
      const node = view.nodes.find(
        (other) => other.kind !== "source" && linkKey(other.id) === linkKey(noteId),
      );
      return node === undefined ? (
        <Page title={t.errors.notFoundTitle}>
          <div className="narrow">
            <p className="empty">{t.notePage.notFound}</p>
            <p style={{ marginTop: 16 }}>
              <Link to="/graph" className="button">
                {t.notePage.backToGraph}
              </Link>
            </p>
          </div>
        </Page>
      ) : (
        <NotePage key={node.id} node={node} view={view} index={indexGraph(view, library)} />
      );
    },
  });
}

function useNoteResearch(node: GraphNode, isNote: boolean) {
  const { extend: extendAtOpen } = Route.useSearch();
  const found = AsyncResult.getOrElse(useAtomValue(noteResearchSessionAtom(node.id)), () => null);
  const [started, setStarted] = useState<string | null>(null);
  const sessionId = started ?? found?.id ?? null;
  const research = AsyncResult.getOrElse(
    useAtomValue(sessionId === null ? noSessionAtom : sessionAtom(sessionId)),
    () => found,
  );
  const [extending, setExtending] = useState(isNote && extendAtOpen === true);
  return { research, extending, setExtending, setStarted };
}

function useShownBody(node: GraphNode, view: GraphView) {
  const [unsaved, setUnsaved] = useState(false);
  const [shown, setShown] = useState(node.body);
  if (node.body !== shown && !unsaved) setShown(node.body);
  const beforeSave = useRef<GraphView | null>(null);
  const [savedFrom, setSavedFrom] = useState<GraphView | null>(null);
  const [generation, setGeneration] = useState(0);
  if (savedFrom !== null && view !== savedFrom) {
    setSavedFrom(null);
    setGeneration(generation + 1);
  }
  const markSaving = () => {
    beforeSave.current = view;
  };
  const markSaved = () => {
    setUnsaved(false);
    setSavedFrom(beforeSave.current);
  };
  return { shown, generation, setUnsaved, markSaving, markSaved };
}

function NotePage({
  node,
  view,
  index,
}: {
  readonly node: GraphNode;
  readonly view: GraphView;
  readonly index: GraphIndex;
}) {
  const t = useT();
  const navigate = useNavigate();
  const isNote = node.kind === "note";
  const { research, extending, setExtending, setStarted } = useNoteResearch(node, isNote);
  const showResearch = isNote && (extending || research !== null);
  const { shown, generation, setUnsaved, markSaving, markSaved } = useShownBody(node, view);

  const source: Source | undefined = index.sources.get(node.sourceId ?? "");
  const linked = index.linked.get(node.id) ?? [];
  const linkedKeys = new Set(linked.map((other) => linkKey(other.id)));
  const toGraph = () => navigate({ to: "/graph", search: { node: node.id } });

  return (
    <Page
      title={node.title}
      sub={
        <Link to="/graph" search={{ node: node.id }} className="link-button">
          {t.notePage.backToGraph}
        </Link>
      }
      actions={
        <NoteActions
          node={node}
          isNote={isNote}
          extendShown={research === null}
          extending={extending}
          onExtend={() => setExtending(!extending)}
        />
      }
    >
      <div className="columns note-page">
        <RewriteNote
          key={`${node.id}\u0000${shown}\u0000${generation}`}
          node={node}
          source={source}
          linking={linkingOf(node, view, index)}
          renderLink={wikilinks(index, constVoid)}
          research={isNote ? research : null}
          linked={linkedKeys}
          onChanged={setUnsaved}
          onClose={() => void toGraph()}
          onSaving={markSaving}
          onSaved={async (id) => {
            markSaved();
            if (id !== node.id) {
              await navigate({ to: "/notes/$noteId", params: { noteId: id }, replace: true });
            }
          }}
        />
        <NoteSide
          node={node}
          research={research}
          showResearch={showResearch}
          linked={linked}
          onStarted={setStarted}
        />
      </div>
    </Page>
  );
}

function ExtendOrPerson({
  node,
  isNote,
  extendShown,
  extending,
  onExtend,
}: {
  readonly node: GraphNode;
  readonly isNote: boolean;
  readonly extendShown: boolean;
  readonly extending: boolean;
  readonly onExtend: () => void;
}) {
  const t = useT();
  if (isNote) {
    return extendShown ? (
      <button type="button" className="button" aria-pressed={extending} onClick={onExtend}>
        {t.notePage.extend}
      </button>
    ) : null;
  }
  return (
    <Link to="/people/$personName" params={{ personName: node.id }} search={{}} className="button">
      {t.people.openPerson(node.title)}
    </Link>
  );
}

function NoteActions(props: {
  readonly node: GraphNode;
  readonly isNote: boolean;
  readonly extendShown: boolean;
  readonly extending: boolean;
  readonly onExtend: () => void;
}) {
  const t = useT();
  const { node, isNote } = props;
  return (
    <>
      <ExtendOrPerson {...props} />
      <Link to="/reading/new" search={{ from: node.id }} className="button">
        {t.notePage.startList}
      </Link>
      {isNote ? (
        <Link to="/notes/$noteId/cards" params={{ noteId: node.id }} className="button">
          {t.graph.makeCards}
        </Link>
      ) : null}
    </>
  );
}

function NoteSide({
  node,
  research,
  showResearch,
  linked,
  onStarted,
}: {
  readonly node: GraphNode;
  readonly research: Session | null;
  readonly showResearch: boolean;
  readonly linked: ReadonlyArray<GraphNode>;
  readonly onStarted: (id: string) => void;
}) {
  const t = useT();
  return (
    <div className="stack">
      {showResearch ? (
        <Research
          draft={node.id}
          session={research}
          title={node.title}
          text=""
          notes={[]}
          extending
          onStarted={(_, id) => onStarted(id)}
        />
      ) : null}
      <Panel
        title={t.newNote.links}
        meta={t.notePage.linksMeta(linked.length)}
        initial={showResearch ? "accent" : "rubric"}
      >
        <div className="panel__body">
          {linked.length === 0 ? (
            <p className="empty">{t.graph.noLinks}</p>
          ) : (
            <NodeList nodes={linked} onShow={constVoid} />
          )}
        </div>
      </Panel>
      <ListsFromNote node={node} initial={showResearch ? "rubric" : "accent"} />
    </div>
  );
}

function ListsFromNote({
  node,
  initial,
}: {
  readonly node: GraphNode;
  readonly initial: "accent" | "rubric";
}) {
  const t = useT();
  const lists = AsyncResult.getOrElse(useAtomValue(readingListsAtom), () => []).filter(
    (list) => list.from !== null && linkKey(list.from) === linkKey(node.id),
  );
  if (lists.length === 0) return null;
  return (
    <Panel title={t.notePage.lists} initial={initial} meta={t.notePage.listsMeta(lists.length)}>
      <div className="panel__body">
        <ul className="graph__list">
          {lists.map((list) => (
            <li key={list.id}>
              <Link to="/reading/$listId" params={{ listId: list.id }} className="graph__link">
                {list.question}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
