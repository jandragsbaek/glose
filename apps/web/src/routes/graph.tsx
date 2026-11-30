import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { type GraphView, type Source } from "@glose/contracts";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Plus } from "lucide-react";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  countsOf,
  GraphActions,
  GraphSide,
  GraphWork,
  lookOf,
  NO_LINKS,
  useFraming,
  useGraphState,
  useResearchSession,
} from "../components/GraphPageParts.tsx";
import { Page, Panel, SkeletonPanel, StorageProblem } from "../components/ui.tsx";
import type { GraphCanvasEvents } from "../graph/GraphCanvas.ts";
import type { GraphIndex } from "../graph/graphIndex.ts";
import { DRAFT_NODE, newDraftId } from "../graph/newNote.ts";
import { useT } from "../i18n/I18n.tsx";
import { graphAtom, sourcesAtom } from "../state/vault.ts";

export const Route = createFileRoute("/graph")({
  component: GraphSection,
  validateSearch: (search: Record<string, unknown>): { readonly node?: string } =>
    typeof search["node"] === "string" ? { node: search["node"] } : {},
});

function GraphSection() {
  const t = useT();
  const graph = useAtomValue(graphAtom);
  const refresh = useAtomRefresh(graphAtom);
  const [starting, setStarting] = useState(false);
  const [returned, setReturned] = useState(false);
  return AsyncResult.matchWithError(graph, {
    onInitial: () => <GraphLoading />,
    onError: () => <GraphProblem onRetry={refresh} />,
    onDefect: () => <GraphProblem onRetry={refresh} />,
    onSuccess: ({ value }) =>
      value.nodes.length === 0 && !starting ? (
        <Page
          title={t.graph.title}
          actions={
            <button
              type="button"
              className="button button--primary"
              autoFocus={returned}
              onClick={() => setStarting(true)}
            >
              <Plus size={16} aria-hidden="true" />
              {t.newNote.open}
            </button>
          }
        >
          <div className="narrow">
            <Panel title={t.graph.title} initial="rubric">
              <div className="panel__body">
                <p className="empty">{t.graph.empty}</p>
              </div>
            </Panel>
          </div>
        </Page>
      ) : (
        <GraphWithSources
          view={value}
          startNew={value.nodes.length === 0}
          onEmpty={() => {
            setStarting(false);
            setReturned(true);
          }}
        />
      ),
  });
}

function GraphWithSources({
  view,
  startNew,
  onEmpty,
}: {
  readonly view: GraphView;
  readonly startNew: boolean;
  readonly onEmpty: () => void;
}) {
  const sources = useAtomValue(sourcesAtom);
  const refresh = useAtomRefresh(sourcesAtom);
  return AsyncResult.matchWithError(sources, {
    onInitial: () => <GraphLoading />,
    onError: () => <GraphProblem onRetry={refresh} />,
    onDefect: () => <GraphProblem onRetry={refresh} />,
    onSuccess: ({ value }) => (
      <GraphPage view={view} sources={value} startNew={startNew} onEmpty={onEmpty} />
    ),
  });
}

function GraphLoading() {
  const t = useT();
  return (
    <Page title={t.graph.title}>
      <SkeletonPanel />
    </Page>
  );
}

function GraphProblem({ onRetry }: { readonly onRetry: () => void }) {
  const t = useT();
  return (
    <Page title={t.graph.title}>
      <div className="narrow">
        <StorageProblem onRetry={onRetry} />
      </div>
    </Page>
  );
}
type GraphPageProps = {
  readonly view: GraphView;
  readonly sources: ReadonlyArray<Source>;
  readonly startNew: boolean;
  readonly onEmpty: () => void;
};

type Navigate = ReturnType<typeof useNavigate>;

const graphEvents = (
  index: GraphIndex,
  navigate: Navigate,
  select: (id: string | null) => unknown,
): GraphCanvasEvents => ({
  onSelect: (id) => {
    if (id !== DRAFT_NODE) void select(id);
  },
  onOpen: (id) => {
    if (id === DRAFT_NODE) return;
    if (index.byId.get(id)?.kind === "source") {
      void navigate({ to: "/sources/$sourceId", params: { sourceId: id } });
      return;
    }
    void navigate({ to: "/notes/$noteId", params: { noteId: id } });
  },
});

function useGraphPage({ view, sources, startNew, onEmpty }: GraphPageProps) {
  const navigate = useNavigate();
  const { node: selectedId } = Route.useSearch();
  const state = useGraphState(startNew);
  const { canvas, desk, fields } = state;
  const newOpener = useRef<HTMLButtonElement>(null);
  const findId = useId();
  const { session, proposed } = useResearchSession(desk, fields.research);
  const look = lookOf(view, sources, { selectedId, query: state.query, aiOnly: state.aiOnly });
  if (state.aiOnly && look.unwritten.length === 0) state.setAiOnly(false);

  const select = (id: string | null) =>
    navigate({ to: "/graph", search: id === null ? {} : { node: id } });
  const startNewNote = () => {
    if (desk !== null) return;
    fields.setNewTitle("");
    fields.setNewText("");
    fields.setLinked(NO_LINKS);
    state.setDesk({ kind: "new", draft: newDraftId() });
  };
  const closeDesk = () => {
    flushSync(() => state.setDesk(null));
    if (view.nodes.length === 0) onEmpty();
    else newOpener.current?.focus();
  };
  const show = (id: string) => canvas?.centerOn(id);
  const find = (id: string) => {
    void select(id);
    show(id);
  };
  const saved = async (id: string) => {
    state.setDesk(null);
    await select(id);
    requestAnimationFrame(() => {
      canvas?.centerOn(id);
      canvas?.focus();
    });
  };

  useFraming(
    canvas,
    desk === null || fields.leafWidth === 0 ? "" : [DRAFT_NODE, ...proposed].join("\n"),
  );
  const events = graphEvents(look.index, navigate, select);
  const unselect = () => void select(null);
  return {
    state,
    look,
    newOpener,
    findId,
    session,
    proposed,
    events,
    startNewNote,
    closeDesk,
    show,
    find,
    saved,
    unselect,
  };
}

function GraphPage(props: GraphPageProps) {
  const t = useT();
  const { view } = props;
  const page = useGraphPage(props);
  const { state, look } = page;
  const counts = countsOf(view);
  return (
    <Page
      title={t.graph.title}
      sub={t.graph.counts({
        notes: counts.notes,
        sources: counts.sources,
        links: view.links.length,
        people: counts.people,
      })}
      fill
      actions={
        <GraphActions
          findId={page.findId}
          query={state.query}
          onQuery={state.setQuery}
          findings={look.findings}
          onFind={page.find}
          opener={page.newOpener}
          onNew={page.startNewNote}
        />
      }
    >
      <div className="graph">
        <GraphWork
          view={view}
          look={look}
          state={state}
          session={page.session}
          proposed={page.proposed}
          events={page.events}
          onNew={page.startNewNote}
          onClose={page.closeDesk}
          onSaved={page.saved}
        />
        <aside className="graph__side">
          <GraphSide
            state={state}
            session={page.session}
            view={view}
            look={look}
            onShow={page.show}
            onClose={page.unselect}
          />
        </aside>
      </div>
    </Page>
  );
}
