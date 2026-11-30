import { useAtomSet } from "@effect/atom-react";
import type { CatalogRecord } from "@glose/contracts";
import * as Exit from "effect/Exit";
import { type SubmitEvent, useId, useRef, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { searchCatalogAtom } from "../state/vault.ts";
import { CallNumber, Notice } from "./ui.tsx";

type Search =
  | { readonly _tag: "Idle" }
  | { readonly _tag: "Searching" }
  | { readonly _tag: "Found"; readonly records: ReadonlyArray<CatalogRecord> }
  | { readonly _tag: "Unavailable" };

const queryOf = (entry: FormDataEntryValue | null) =>
  (typeof entry === "string" ? entry : "").trim();

function useCatalogSearch() {
  const searchCatalog = useAtomSet(searchCatalogAtom, { mode: "promiseExit" });
  const [search, setSearch] = useState<Search>({ _tag: "Idle" });
  const [folded, setFolded] = useState(false);
  const latest = useRef(0);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = queryOf(new FormData(event.currentTarget).get("query"));
    if (query === "") return;
    const request = ++latest.current;
    setFolded(false);
    setSearch({ _tag: "Searching" });
    const exit = await searchCatalog({ payload: { query } });
    if (request !== latest.current) return;
    setSearch(
      Exit.isSuccess(exit) ? { _tag: "Found", records: exit.value } : { _tag: "Unavailable" },
    );
  };
  return { search, folded, setFolded, submit };
}

function SearchForm({
  inputId,
  searching,
  onSubmit,
}: {
  readonly inputId: string;
  readonly searching: boolean;
  readonly onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  const t = useT();
  const hintId = `${inputId}-hint`;
  return (
    <form role="search" onSubmit={onSubmit}>
      <div className="field">
        <label className="field__label" htmlFor={inputId}>
          {t.addSource.searchLabel}
        </label>
        <div className="find-book__row">
          <input
            id={inputId}
            name="query"
            type="search"
            className="input"
            autoComplete="off"
            aria-describedby={hintId}
          />
          <button type="submit" className="button" disabled={searching}>
            {t.addSource.search}
          </button>
        </div>
        <p className="field__hint" id={hintId}>
          {t.addSource.findHint}
        </p>
      </div>
    </form>
  );
}

export function FindBook({
  chosen,
  onChoose,
}: {
  readonly chosen: string | null;
  readonly onChoose: (record: CatalogRecord) => void;
}) {
  const t = useT();
  const { search, folded, setFolded, submit } = useCatalogSearch();
  const listRef = useRef<HTMLUListElement>(null);
  const inputId = useId();

  const records = search._tag === "Found" ? search.records : [];
  const showOnlyChosen =
    folded && records.length > 1 && records.some((record) => record.id === chosen);
  const shown = showOnlyChosen ? records.filter((record) => record.id === chosen) : records;

  return (
    <div className="find-book">
      <SearchForm
        inputId={inputId}
        searching={search._tag === "Searching"}
        onSubmit={(event) => void submit(event)}
      />
      <div aria-live="polite" className="find-book__answer">
        {search._tag === "Searching" ? <p className="status">{t.addSource.searching}</p> : null}
        {search._tag === "Unavailable" ? (
          <Notice tone="warning">
            <p>{t.addSource.unavailable}</p>
          </Notice>
        ) : null}
        {search._tag === "Found" && records.length === 0 ? (
          <p className="status">{t.addSource.noResults}</p>
        ) : null}
        {shown.length > 0 ? (
          <ul ref={listRef} className="catalog-results" aria-label={t.addSource.results}>
            {shown.map((record) => (
              <li key={record.id}>
                <CatalogChoice
                  record={record}
                  chosen={record.id === chosen}
                  onChoose={() => {
                    setFolded(true);
                    onChoose(record);
                  }}
                />
              </li>
            ))}
          </ul>
        ) : null}
        {showOnlyChosen ? (
          <button
            type="button"
            className="link-button find-book__more"
            onClick={() => {
              setFolded(false);
              requestAnimationFrame(() =>
                listRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus(),
              );
            }}
          >
            {t.addSource.showResults(records.length)}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function CatalogChoice({
  record: { details },
  chosen,
  onChoose,
}: {
  readonly record: CatalogRecord;
  readonly chosen: boolean;
  readonly onChoose: () => void;
}) {
  const t = useT();
  const author = [details.givenName, details.familyName].filter(Boolean).join(" ");
  const edition = t.addSource.resultEdition(details.publisher, details.editionYear);
  const parts = [
    author,
    details.firstPublished === null ? null : t.source.firstPublished(details.firstPublished),
    edition,
  ].filter((part): part is string => part !== null && part !== "");
  return (
    <button type="button" className="choice" aria-pressed={chosen} onClick={onChoose}>
      <CallNumber source={details} />
      <span className="choice__text">
        <cite>
          {details.title}
          <span className="sr-only">{t.addSource.partBreak}</span>
        </cite>
        {parts.map((part) => (
          <span key={part} className="choice__meta">
            {part}
            <span className="sr-only">{t.addSource.partBreak}</span>
          </span>
        ))}
      </span>
    </button>
  );
}
