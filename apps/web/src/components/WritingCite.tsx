import { type GraphNode, linkKey, type Source } from "@glose/contracts";
import { Search } from "lucide-react";
import { type KeyboardEvent, type RefObject, useEffect, useId, useRef, useState } from "react";

import { byText, noteExcerpt, rankOf, slipIndex } from "../domain/writing.ts";
import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { CallNumber } from "./ui.tsx";
import { isMac } from "./WritingDeskBar.tsx";

const MAX_MATCHES = 40;

export interface CiteTarget {
  readonly from: number;
  readonly to: number;
  readonly top: number;
  readonly editing: { readonly target: string; readonly location: string | null } | null;
  readonly focusPage: boolean;
  readonly typed: boolean;
  readonly opened: number;
}

export type CloseReason = "escape" | "outside";

export const isDeskCiteKey = (event: KeyboardEvent) =>
  event.key.toLowerCase() === "k" &&
  !event.shiftKey &&
  (isMac() ? event.metaKey : event.ctrlKey) &&
  !(
    event.target instanceof Element &&
    event.target.closest(".cm-editor, .cite-slip, .web-link-slip, .graph-beside") !== null
  );

type Match = {
  readonly node: GraphNode;
  readonly source: Source | null;
  readonly key: string;
  readonly rank: number;
};

const matchOrder =
  (current: string, first: ReadonlySet<string>, searching: boolean) =>
  (a: Match, b: Match): number => {
    const own = searching ? 0 : Number(b.key === current) - Number(a.key === current);
    if (own !== 0) return own;
    if (a.rank !== b.rank) return a.rank - b.rank;
    const uncited = Number(!first.has(a.key)) - Number(!first.has(b.key));
    if (uncited !== 0) return uncited;
    const kind = Number(a.node.kind === "source") - Number(b.node.kind === "source");
    if (kind !== 0) return kind;
    return byText(a.node.id, b.node.id);
  };

const pickedCite = (
  matches: ReadonlyArray<Match>,
  slip: { readonly target: CiteTarget; readonly active: string | null },
  current: string,
) => {
  const { editing } = slip.target;
  const { active } = slip;
  const picked = matches.find((match) => match.key === linkKey(active ?? ""))?.node ?? null;
  const missing =
    editing !== null && picked === null && linkKey(active ?? "") === current
      ? editing.target
      : null;
  const chosen = picked ?? (missing === null ? (matches[0]?.node ?? null) : null);
  return { missing, chosen };
};

const chooseCite = (slip: {
  readonly target: CiteTarget;
  readonly nodes: ReadonlyArray<GraphNode>;
  readonly sources: ReadonlyArray<Source>;
  readonly cited: ReadonlyArray<string>;
  readonly query: string;
  readonly active: string | null;
  readonly page: string;
  readonly inherited: boolean;
}) => {
  const editing = slip.target.editing;
  const { entries, sourceOf } = slipIndex(slip.nodes, slip.sources);
  const current = linkKey(editing?.target ?? "");
  const first = new Set(slip.cited.map(linkKey));
  const words = slip.query.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const matches: ReadonlyArray<Match> = entries
    .flatMap((entry): ReadonlyArray<Match> => {
      if (entry.node.kind === "person") return [];
      const rank = rankOf(words, entry);
      return rank === null
        ? []
        : [{ node: entry.node, source: entry.source, key: entry.key, rank }];
    })
    .sort(matchOrder(current, first, words.length > 0))
    .slice(0, MAX_MATCHES);
  const { missing, chosen } = pickedCite(matches, slip, current);
  const ownPage = chosen?.kind === "note" ? chosen.page : null;
  const chosenVideo = chosen !== null && sourceOf(chosen)?.kind === "video";
  const carried = slip.inherited && chosen !== null && linkKey(chosen.id) !== current;
  const pageText = (carried ? "" : slip.page).trim();
  const typedPage = pageText === "" ? null : pageText;
  return { words, matches, missing, chosen, ownPage, chosenVideo, carried, typedPage };
};

type CiteChoice = ReturnType<typeof chooseCite>;

const useOutsideClose = (
  slip: RefObject<HTMLDivElement | null>,
  onClose: (reason: CloseReason) => void,
) => {
  const close = useRef(onClose);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a ref, not state: the outside-click listener, made once, calls the newest close.
  useEffect(() => {
    close.current = onClose;
  });
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- DOM, not state: a click outside the slip closes it, as a popover does.
  useEffect(() => {
    const outside = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || slip.current?.contains(target) === true) return;
      if (target.closest(".prose-editor__ref, .gloss__head") !== null) return;
      close.current("outside");
    };
    const listen = window.setTimeout(() => document.addEventListener("mousedown", outside), 0);
    slip.current?.scrollIntoView({ block: "nearest" });
    return () => {
      window.clearTimeout(listen);
      document.removeEventListener("mousedown", outside);
    };
  }, [slip]);
};

const citeHint = (t: Messages, choice: CiteChoice): string | null => {
  const { chosen, ownPage, typedPage, chosenVideo } = choice;
  if (chosen === null || typedPage !== null) return null;
  if (chosen.kind === "source") {
    return chosenVideo ? t.watch.citeTimeSource : t.writing.citePageSource;
  }
  if (ownPage === null) return chosenVideo ? t.watch.citeTimeMissing : t.writing.citePageMissing;
  return t.writing.citePageFromNote(t.source.page(ownPage, chosenVideo));
};

const excerptOf = (t: Messages, node: GraphNode, words: ReadonlyArray<string>): string => {
  if (node.kind === "source") return t.writing.citeSource;
  const excerpt = noteExcerpt(node.body, words);
  return excerpt === "" ? t.writing.citeNote : excerpt;
};

function CiteFind({
  findId,
  listId,
  activeIndex,
  autoFocus,
  expanded,
  query,
  onQuery,
  onMove,
}: {
  readonly findId: string;
  readonly listId: string;
  readonly activeIndex: number;
  readonly autoFocus: boolean;
  readonly expanded: boolean;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly onMove: (step: number) => void;
}) {
  const t = useT();
  return (
    <div className="cite-slip__find">
      <Search className="cite-slip__icon" aria-hidden="true" />
      <label className="sr-only" htmlFor={findId}>
        {t.writing.citeSearch}
      </label>
      <input
        id={findId}
        className="cite-slip__input"
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={activeIndex < 0 ? undefined : `${listId}-${activeIndex}`}
        placeholder={t.writing.citeFind}
        autoFocus={autoFocus}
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

function CiteList({
  listId,
  choice,
  editing,
  onCite,
  onPick,
}: {
  readonly listId: string;
  readonly choice: CiteChoice;
  readonly editing: CiteTarget["editing"];
  readonly onCite: (target: string, page: string | null) => void;
  readonly onPick: (id: string) => void;
}) {
  const t = useT();
  const { matches, chosen, typedPage, words } = choice;
  if (matches.length === 0) {
    return (
      <p className="cite-slip__empty" role="status">
        {t.writing.citeEmpty}
      </p>
    );
  }
  return (
    <ul className="cite-slip__list" id={listId} role="listbox" aria-label={t.writing.citeSearch}>
      {matches.map(({ node, source }, index) => (
        <li
          key={node.id}
          id={`${listId}-${index}`}
          role="option"
          aria-selected={node.id === chosen?.id}
          className="cite-slip__option"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (
              editing === null &&
              (typedPage !== null || (node.kind === "note" && node.page !== null))
            ) {
              onCite(node.id, typedPage);
              return;
            }
            onPick(node.id);
          }}
          onDoubleClick={() => onCite(node.id, typedPage)}
        >
          <span className="cite-slip__title">{node.kind === "source" ? node.title : node.id}</span>
          {source === null ? null : (
            <CallNumber source={source} page={node.kind === "note" ? node.page : null} />
          )}
          <span className="cite-slip__excerpt">{excerptOf(t, node, words)}</span>
        </li>
      ))}
    </ul>
  );
}

function CiteFoot({
  ids,
  pageField,
  choice,
  target,
  page,
  onPage,
  onRemove,
}: {
  readonly ids: { readonly pageId: string; readonly hintId: string };
  readonly pageField: RefObject<HTMLInputElement | null>;
  readonly choice: CiteChoice;
  readonly target: CiteTarget;
  readonly page: string;
  readonly onPage: (page: string) => void;
  readonly onRemove: () => void;
}) {
  const t = useT();
  const { chosen, missing, ownPage, typedPage, chosenVideo, carried } = choice;
  return (
    <div className="cite-slip__foot">
      <label className="cite-slip__page-label" htmlFor={ids.pageId}>
        {chosenVideo ? t.watch.time : t.writing.citePage}
      </label>
      <input
        ref={pageField}
        id={ids.pageId}
        className="input cite-slip__page"
        inputMode="text"
        autoComplete="off"
        autoFocus={target.focusPage}
        aria-describedby={ids.hintId}
        placeholder={ownPage ?? ""}
        value={carried ? "" : page}
        onChange={(event) => onPage(event.target.value)}
      />
      <p
        className={
          ownPage === null && typedPage === null && chosen !== null
            ? "cite-slip__hint cite-slip__hint--missing"
            : "cite-slip__hint"
        }
        id={ids.hintId}
      >
        {citeHint(t, choice)}
      </p>
      {target.editing === null ? null : (
        <button type="button" className="button button--quiet" onClick={onRemove}>
          {t.writing.citeRemove}
        </button>
      )}
      <button
        type="submit"
        className="button button--primary"
        disabled={chosen === null && missing === null}
      >
        {target.editing === null ? t.writing.citeAction : t.writing.citeSave}
        <kbd className="key" aria-hidden="true">
          {isMac() ? "↵" : "Enter"}
        </kbd>
      </button>
    </div>
  );
}

type CiteSlipProps = {
  readonly target: CiteTarget;
  readonly nodes: ReadonlyArray<GraphNode>;
  readonly sources: ReadonlyArray<Source>;
  readonly cited: ReadonlyArray<string>;
  readonly onCite: (target: string, page: string | null) => void;
  readonly onRemove: () => void;
  readonly onClose: (reason: CloseReason) => void;
};

const useCiteSlip = ({ target, nodes, sources, cited, onCite, onClose }: CiteSlipProps) => {
  const listId = useId();
  const findId = useId();
  const pageId = useId();
  const hintId = useId();
  const slip = useRef<HTMLDivElement | null>(null);
  const pageField = useRef<HTMLInputElement | null>(null);
  const editing = target.editing;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(editing?.target ?? null);
  const [page, setPage] = useState(editing?.location ?? "");
  const [inherited, setInherited] = useState(editing?.location != null);
  const choice = chooseCite({ target, nodes, sources, cited, query, active, page, inherited });
  const { matches, chosen, missing, typedPage } = choice;
  useOutsideClose(slip, onClose);

  const move = (step: number) => {
    if (matches.length === 0) return;
    const at = matches.findIndex((match) => match.node.id === chosen?.id);
    const next = matches[(at + step + matches.length) % matches.length];
    if (next === undefined) return;
    setActive(next.node.id);
    document.getElementById(`${listId}-${matches.indexOf(next)}`)?.scrollIntoView({
      block: "nearest",
    });
  };

  const cite = () => {
    const target = chosen?.id ?? missing;
    if (target === null) return;
    onCite(target, typedPage);
  };

  const typeQuery = (next: string) => {
    setQuery(next);
    setActive(null);
  };

  const pick = (id: string) => {
    setActive(id);
    pageField.current?.focus();
  };

  const typePage = (next: string) => {
    setPage(next);
    setInherited(false);
  };

  const ids = { listId, findId, pageId, hintId };
  return { ids, slip, pageField, query, page, choice, move, cite, typeQuery, pick, typePage };
};

export function CiteSlip(props: CiteSlipProps) {
  const { target, onCite, onRemove, onClose } = props;
  const t = useT();
  const { ids, slip, pageField, query, page, choice, move, cite, typeQuery, pick, typePage } =
    useCiteSlip(props);
  return (
    <div
      ref={slip}
      className="cite-slip"
      role="dialog"
      aria-label={t.writing.citeTitle}
      style={{ top: target.top }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose("escape");
        }
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          cite();
        }}
      >
        <CiteFind
          findId={ids.findId}
          listId={ids.listId}
          activeIndex={choice.matches.findIndex((match) => match.node.id === choice.chosen?.id)}
          autoFocus={!target.focusPage}
          expanded={choice.matches.length > 0}
          query={query}
          onQuery={typeQuery}
          onMove={move}
        />
        <CiteList
          listId={ids.listId}
          choice={choice}
          editing={target.editing}
          onCite={onCite}
          onPick={pick}
        />
        <CiteFoot
          ids={ids}
          pageField={pageField}
          choice={choice}
          target={target}
          page={page}
          onPage={typePage}
          onRemove={onRemove}
        />
      </form>
    </div>
  );
}
