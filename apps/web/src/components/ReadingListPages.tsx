import { useAtomSet } from "@effect/atom-react";
import { type FoundPage, pageAuthorship, type ReadingList } from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { ExternalLink } from "lucide-react";
import { useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import {
  dropReadingPageAtom,
  keepReadingPageAtom,
  READING_LIST_KEYS,
} from "../state/readingLists.ts";
import { SESSION_KEYS } from "../state/sessions.ts";
import { KEYS } from "../state/vault.ts";
import { CallNumber, Notice } from "./ui.tsx";

export function ListFoundPages({
  list,
  pages,
}: {
  readonly list: ReadingList;
  readonly pages: ReadonlyArray<FoundPage>;
}) {
  const t = useT();
  return (
    <ol className="found" aria-label={t.readingList.found}>
      {pages.map((page) => (
        <li key={page.id}>
          <ListPageSlip list={list} page={page} />
        </li>
      ))}
    </ol>
  );
}

function usePageDecisions(list: ReadingList, page: FoundPage) {
  const keep = useAtomSet(keepReadingPageAtom, { mode: "promiseExit" });
  const drop = useAtomSet(dropReadingPageAtom, { mode: "promiseExit" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"keepFailed" | "pageGone" | null>(null);
  const payload = { list: list.id, page: page.id };

  const onKeep = async () => {
    setBusy(true);
    const exit = await keep({
      payload,
      reactivityKeys: [
        ...READING_LIST_KEYS.lists,
        ...SESSION_KEYS.sessions,
        ...KEYS.sources,
        ...KEYS.graph,
      ],
    });
    setBusy(false);
    if (Exit.isSuccess(exit)) return;
    const error = Cause.findErrorOption(exit.cause);
    setProblem(
      Option.isSome(error) && error.value._tag === "PageRefused" ? "pageGone" : "keepFailed",
    );
  };

  const onDrop = async () => {
    setBusy(true);
    const exit = await drop({ payload, reactivityKeys: SESSION_KEYS.sessions });
    setBusy(false);
    setProblem(Exit.isFailure(exit) ? "keepFailed" : null);
  };

  return { busy, problem, onKeep, onDrop };
}

function ListPageSlip({ list, page }: { readonly list: ReadingList; readonly page: FoundPage }) {
  const t = useT();
  const { busy, problem, onKeep, onDrop } = usePageDecisions(list, page);

  const authorship = pageAuthorship(page);
  const meta = [
    page.author,
    authorship.site,
    authorship.firstPublished === null ? null : String(authorship.firstPublished),
    page.minutes === undefined ? null : t.readingList.minutes(page.minutes),
  ].filter((part) => part !== null);
  const [quote] = page.quotes;

  return (
    <article className="found__slip reading-slip" aria-busy={busy || undefined}>
      <header className="found__head">
        <CallNumber source={authorship} />
        <h4 className="found__title">
          <a href={page.url} target="_blank" rel="noreferrer">
            {page.title}
            <ExternalLink className="found__out" aria-label={t.research.openPage} />
          </a>
        </h4>
      </header>
      <p className="found__meta">{meta.join(" · ")}</p>
      {quote === undefined ? null : (
        <blockquote className="found__quote">
          {quote.text} <span className="found__para">{t.newNote.paragraph(quote.paragraph)}</span>
        </blockquote>
      )}
      <p className="found__why">{page.why}</p>
      {page.place === undefined ? null : (
        <p className="reading-slip__go">
          {t.readingList.wouldGo} <strong>{t.readingList.places[page.place]}</strong>
        </p>
      )}
      <div className="found__foot">
        <span className="found__acts reading-slip__acts">
          <button
            type="button"
            className="button button--small"
            disabled={busy}
            onClick={() => void onKeep()}
          >
            {t.research.keep}
          </button>
          <button
            type="button"
            className="button button--quiet button--small"
            disabled={busy}
            onClick={() => void onDrop()}
          >
            {t.research.drop}
          </button>
        </span>
      </div>
      {problem === null ? null : (
        <Notice tone="error">
          <p>{t.readingList[problem]}</p>
        </Notice>
      )}
    </article>
  );
}
