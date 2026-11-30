import {
  type CitedQuote,
  type FoundPage,
  type ImportText,
  type NoteQuote,
  PageRefused,
  parseArticle,
  type Source,
  StorageError,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type * as WebPages from "../research/WebPages.ts";
import { webUrl } from "../research/WebPages.ts";
import { findWholeQuote } from "../research/wholeQuote.ts";
import type * as Sources from "../vault/Sources.ts";
import { footnoteOf, linkSafe, sourceOfPage } from "./researchFiles.ts";

interface Citing {
  readonly sources: Sources.Sources["Service"];
  readonly webPages: WebPages.WebPages["Service"];
}

export const quoteKey = (quote: { readonly text: string; readonly paragraph: number }) =>
  `${quote.paragraph}\u0000${quote.text}`;

interface Preparing {
  readonly quotes: ReadonlyArray<NoteQuote>;
  readonly today: string;
  readonly library: ReadonlyArray<Source>;
}

const knownSource = (library: ReadonlyArray<Source>, page: FoundPage) =>
  library.find((source) => source.id === page.source) ??
  library.find(
    (source) => source.url !== null && webUrl(source.url)?.href === webUrl(page.url)?.href,
  );

const pageMarkdown = (
  { webPages, sources }: Citing,
  page: FoundPage,
  known: Source | undefined,
) => {
  if (known === undefined) {
    return webPages.read(page.url).pipe(
      Effect.catchTags({
        PageUnreadable: () => Effect.fail(new PageRefused({ page: page.id, reason: "unreadable" })),
      }),
      Effect.map((read) => read.markdown),
    );
  }
  return sources.articleText(known.id).pipe(
    Effect.catchTags({
      SourceNotFound: () => Effect.fail(new PageRefused({ page: page.id, reason: "quote-gone" })),
      PassageRefused: () => Effect.fail(new PageRefused({ page: page.id, reason: "quote-gone" })),
    }),
  );
};

export const prepare = Effect.fn("Sessions.prepareKeptPage")(function* (
  deps: Citing,
  page: FoundPage,
  { quotes, today, library }: Preparing,
) {
  const known = knownSource(library, page);
  const markdown =
    known !== undefined && quotes.length === 0 ? "" : yield* pageMarkdown(deps, page, known);
  const article = parseArticle(markdown);
  const located = new Map<string, number>();
  for (const quote of quotes) {
    const match = findWholeQuote(article, quote.text);
    if (match === null) return yield* new PageRefused({ page: page.id, reason: "quote-gone" });
    located.set(quoteKey(quote), match.n);
  }
  return {
    located,
    known: known?.id ?? null,
    details: sourceOfPage(page, markdown, today),
  };
});

type Prepared = Effect.Success<ReturnType<typeof prepare>>;

interface Cited {
  readonly prepared: ReadonlyMap<string, Prepared>;
  readonly sourceIds: ReadonlyMap<string, string>;
}

const planNames = Effect.fn("Sessions.planSourceNames")(function* (
  sources: Sources.Sources["Service"],
  noteName: string,
  pages: ReadonlyArray<ImportText>,
) {
  const taken = new Set([noteName.toLocaleLowerCase("und")]);
  const planned: Array<ImportText> = [];
  for (const details of pages) {
    const site = linkSafe(details.container ?? "")
      .slice(0, 30)
      .trim();
    const prefix = `${details.familyName} ${details.firstPublished ?? ""} `.length;
    const short = details.title.slice(0, Math.max(10, 110 - prefix - site.length - 6)).trim();
    const titles = [
      details.title,
      ...Array.from({ length: 9 }, (_, n) => `${short} (${site})${n === 0 ? "" : ` ${n + 1}`}`),
    ];
    let chosen: ImportText | null = null;
    for (const title of titles) {
      const id = yield* sources.freeId({ ...details, title });
      if (id === null || taken.has(id.toLocaleLowerCase("und"))) continue;
      taken.add(id.toLocaleLowerCase("und"));
      chosen = { ...details, title };
      break;
    }
    if (chosen === null) {
      return yield* new StorageError({
        detail: `No free file name for the Source ${details.title}.`,
      });
    }
    planned.push(chosen);
  }
  return planned;
});

const importSource = (sources: Sources.Sources["Service"], details: ImportText) =>
  sources.importText(details).pipe(
    Effect.catchTags({
      SourceNameTaken: (taken) =>
        Effect.fail(new StorageError({ detail: `A Source named ${taken.fileName} exists.` })),
    }),
  );

export const prepareCited = Effect.fn("Sessions.prepareCitedPages")(function* (
  deps: Citing,
  pages: ReadonlyArray<FoundPage>,
  quotes: ReadonlyArray<NoteQuote>,
) {
  const today = new Date(yield* Clock.currentTimeMillis).toISOString().slice(0, 10);
  const library = pages.length === 0 ? [] : yield* deps.sources.list;
  const prepared = new Map<string, Prepared>();
  for (const page of pages) {
    const cited = quotes.filter((quote) => quote.page === page.id);
    prepared.set(page.id, yield* prepare(deps, page, { quotes: cited, today, library }));
  }
  return prepared;
});

export const importCited = Effect.fn("Sessions.importCitedSources")(function* (
  sources: Sources.Sources["Service"],
  noteName: string,
  prepared: ReadonlyMap<string, Prepared>,
) {
  const fresh = [...prepared].filter(([, page]) => page.known === null);
  const planned = yield* planNames(
    sources,
    noteName,
    fresh.map(([, page]) => page.details),
  );
  const sourceIds = new Map<string, string>();
  for (const [id, page] of prepared) {
    if (page.known !== null) sourceIds.set(id, page.known);
  }
  for (const [index, [id]] of fresh.entries()) {
    const details = planned[index];
    if (details === undefined) return yield* Effect.die(`No file name was planned for ${id}.`);
    const source = yield* importSource(sources, details);
    sourceIds.set(id, source.id);
  }
  return sourceIds;
});

export const footnotesOf = (cited: Cited, quotes: ReadonlyArray<CitedQuote>) =>
  Effect.forEach(quotes, (quote) => {
    const source = cited.sourceIds.get(quote.page);
    const paragraph = cited.prepared.get(quote.page)?.located.get(quoteKey(quote));
    if (source === undefined || paragraph === undefined) {
      return Effect.die(`The quote on ${quote.page} has no Source.`);
    }
    return Effect.succeed({ label: quote.label, text: footnoteOf(quote.text, source, paragraph) });
  });

export const listedSource = Effect.fn("Sessions.listedSource")(function* (
  { sources }: Citing,
  prepared: Prepared,
) {
  if (prepared.known !== null) return prepared.known;
  const [planned] = yield* planNames(sources, "", [prepared.details]);
  if (planned === undefined) return yield* Effect.die("No file name was planned for the page.");
  const created = yield* importSource(sources, planned);
  return created.id;
});
