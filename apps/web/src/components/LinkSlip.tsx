import { type GraphNode, linkKey, type Source } from "@glose/contracts";
import { Search } from "lucide-react";
import { type FocusEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { byText, noteExcerpt, rankOf, type SlipEntry, slipIndex } from "../domain/writing.ts";
import { useT } from "../i18n/I18n.tsx";
import { CallNumber } from "./ui.tsx";
import { isMac } from "./WritingDeskBar.tsx";

const MAX_MATCHES = 40;
const KIND_ORDER: Record<GraphNode["kind"], number> = { person: 0, note: 1, source: 2 };

type Choice =
  | { readonly id: string; readonly node: GraphNode; readonly source: Source | null }
  | { readonly id: string; readonly node: null; readonly source: null };

interface Match {
  readonly node: GraphNode;
  readonly source: Source | null;
  readonly rank: number;
}

const byMatch = (a: Match, b: Match) => {
  const byRank = a.rank - b.rank;
  if (byRank !== 0) return byRank;
  const byKind = KIND_ORDER[a.node.kind] - KIND_ORDER[b.node.kind];
  return byKind === 0 ? byText(a.node.title, b.node.title) : byKind;
};

const slipOptions = (query: string, self: string, entries: ReadonlyArray<SlipEntry>) => {
  const words = query.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const selfKey = linkKey(self);
  const matches = entries
    .flatMap((entry) => {
      if (entry.key === selfKey) return [];
      const rank = rankOf(words, entry);
      return rank === null ? [] : [{ node: entry.node, source: entry.source, rank }];
    })
    .sort(byMatch)
    .slice(0, MAX_MATCHES);
  const typed = query.trim();
  const typedKey = linkKey(typed);
  const named = entries.some((entry) => entry.key === typedKey);
  const options: ReadonlyArray<Choice> = [
    ...matches.map((match) => ({ ...match, id: match.node.id })),
    ...(typed === "" || named ? [] : [{ id: typed, node: null, source: null }]),
  ];
  return { words, options };
};

const useSlipClose = (onClose: (query: string, back: boolean) => void, query: string) => {
  const slip = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  const latestQuery = useRef(query);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a ref, not state: the outside-click listener, made once, calls the newest close.
  useEffect(() => {
    close.current = onClose;
    latestQuery.current = query;
  });
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- DOM, not state: a click outside the slip closes it, as a popover does.
  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (event.target instanceof Node && slip.current?.contains(event.target) === true) return;
      close.current(latestQuery.current, false);
    };
    const listen = window.setTimeout(() => document.addEventListener("mousedown", outside), 0);
    slip.current?.scrollIntoView({ block: "nearest" });
    return () => {
      window.clearTimeout(listen);
      document.removeEventListener("mousedown", outside);
    };
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose(query, true);
    }
  };
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && slip.current?.contains(next) === true) return;
    if (next !== null) onClose(query, false);
  };
  return { slip, onKeyDown, onBlur };
};

const useSlipChoice = (options: ReadonlyArray<Choice>, listId: string) => {
  const [active, setActive] = useState<string | null>(null);
  const chosen = options.find((option) => option.id === active) ?? options[0] ?? null;
  const activeIndex = chosen === null ? -1 : options.indexOf(chosen);
  const move = (step: number) => {
    if (options.length === 0) return;
    const next = options[(activeIndex + step + options.length) % options.length];
    if (next === undefined) return;
    setActive(next.id);
    document.getElementById(`${listId}-${options.indexOf(next)}`)?.scrollIntoView({
      block: "nearest",
    });
  };
  return { chosen, activeIndex, move, setActive };
};

export function LinkSlip({
  top,
  initialQuery,
  self,
  nodes,
  sources,
  onLink,
  onClose,
}: {
  readonly top: number;
  readonly initialQuery: string;
  readonly self: string;
  readonly nodes: ReadonlyArray<GraphNode>;
  readonly sources: ReadonlyArray<Source>;
  readonly onLink: (target: string) => void;
  readonly onClose: (query: string, back: boolean) => void;
}) {
  const t = useT();
  const listId = useId();
  const findId = useId();
  const [query, setQuery] = useState(initialQuery);
  const { words, options } = slipOptions(query, self, slipIndex(nodes, sources).entries);
  const { chosen, activeIndex, move, setActive } = useSlipChoice(options, listId);
  const { slip, onKeyDown, onBlur } = useSlipClose(onClose, query);
  return (
    <div
      ref={slip}
      className="cite-slip link-slip"
      role="dialog"
      aria-label={t.links.title}
      style={{ top }}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen !== null) onLink(chosen.id);
        }}
      >
        <SlipFind
          findId={findId}
          listId={listId}
          count={options.length}
          activeIndex={activeIndex}
          query={query}
          onQuery={(next) => {
            setQuery(next);
            setActive(null);
          }}
          onMove={move}
        />
        <SlipOptions
          listId={listId}
          options={options}
          chosenId={chosen?.id}
          words={words}
          onLink={onLink}
        />
        <SlipFoot ready={chosen !== null} />
      </form>
    </div>
  );
}

function SlipFoot({ ready }: { readonly ready: boolean }) {
  const t = useT();
  return (
    <div className="cite-slip__foot link-slip__foot">
      <button type="submit" className="button button--primary" disabled={!ready}>
        {t.links.action}
        <kbd className="key" aria-hidden="true">
          {isMac() ? "↵" : "Enter"}
        </kbd>
      </button>
    </div>
  );
}

function SlipFind({
  findId,
  listId,
  count,
  activeIndex,
  query,
  onQuery,
  onMove,
}: {
  readonly findId: string;
  readonly listId: string;
  readonly count: number;
  readonly activeIndex: number;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly onMove: (step: number) => void;
}) {
  const t = useT();
  return (
    <div className="cite-slip__find">
      <Search className="cite-slip__icon" aria-hidden="true" />
      <label className="sr-only" htmlFor={findId}>
        {t.links.find}
      </label>
      <input
        id={findId}
        className="cite-slip__input"
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        aria-expanded={count > 0}
        aria-controls={count > 0 ? listId : undefined}
        aria-activedescendant={activeIndex < 0 ? undefined : `${listId}-${activeIndex}`}
        placeholder={t.links.find}
        autoFocus
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            onMove(event.key === "ArrowDown" ? 1 : -1);
          }
        }}
      />
    </div>
  );
}

function SlipOptions({
  listId,
  options,
  chosenId,
  words,
  onLink,
}: {
  readonly listId: string;
  readonly options: ReadonlyArray<Choice>;
  readonly chosenId: string | undefined;
  readonly words: ReadonlyArray<string>;
  readonly onLink: (target: string) => void;
}) {
  const t = useT();
  return (
    <>
      <p className="sr-only" role="status">
        {t.graph.found(options.length)}
      </p>
      {options.length === 0 ? (
        <p className="cite-slip__empty">{t.links.empty}</p>
      ) : (
        <ul className="cite-slip__list" id={listId} role="listbox" aria-label={t.links.find}>
          {options.map(({ id, node, source }, index) => (
            <li
              key={id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={id === chosenId}
              className="cite-slip__option"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onLink(id)}
            >
              {node === null ? (
                <span className="cite-slip__title">{t.links.missing(id)}</span>
              ) : (
                <>
                  <span className="cite-slip__title">{node.title}</span>
                  {source === null ? (
                    <span className="link-slip__kind">{t.links.kinds[node.kind]}</span>
                  ) : (
                    <CallNumber source={source} page={node.kind === "note" ? node.page : null} />
                  )}
                  <span className="cite-slip__excerpt">
                    {node.kind === "source" ? t.links.kinds.source : noteExcerpt(node.body, words)}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
