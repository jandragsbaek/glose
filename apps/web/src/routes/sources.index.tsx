import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import type { Source } from "@glose/contracts";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Check, ChevronDown, Plus, Search, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";

import {
  CallNumber,
  Page,
  Panel,
  SkeletonPanel,
  Spine,
  StorageProblem,
} from "../components/ui.tsx";
import {
  type CitationFilter,
  filterRecords,
  groupRecords,
  type ReadingFilter,
  type RegisterGroupKey,
  type RegisterOrder,
  type SourceRecord,
  sourceRecords,
} from "../domain/register.ts";
import { coursesOf, shelfOf } from "../domain/course.ts";
import { onDesk } from "../domain/source.ts";
import { authorOf, Desk } from "../components/Desk.tsx";
import { ReadingMarks } from "../components/ReadingMarks.tsx";
import { useLanguage, useT } from "../i18n/I18n.tsx";
import { courseFilesAtom } from "../state/courses.ts";
import { graphAtom, sourcesAtom } from "../state/vault.ts";

export const Route = createFileRoute("/sources/")({
  component: SourcesPage,
  validateSearch: (search: Record<string, unknown>): { readonly source?: string } =>
    typeof search["source"] === "string" ? { source: search["source"] } : {},
});

const ORDERS: ReadonlyArray<RegisterOrder> = ["added", "call", "author"];
const READING_FILTERS: ReadonlyArray<ReadingFilter> = ["all", "in-progress", "done"];
const CITATION_FILTERS: ReadonlyArray<CitationFilter> = ["all", "ready", "missing"];

function SourcesPage() {
  const t = useT();
  const sources = useAtomValue(sourcesAtom);
  const graph = useAtomValue(graphAtom);
  const refreshSources = useAtomRefresh(sourcesAtom);
  const refreshGraph = useAtomRefresh(graphAtom);
  const addSource = (
    <Link to="/sources/new" className="button button--primary">
      <Plus size={16} aria-hidden="true" />
      {t.today.addSource}
    </Link>
  );
  const result = AsyncResult.all([sources, graph]);
  if (AsyncResult.isFailure(result)) {
    return (
      <Page title={t.sources.title} actions={addSource}>
        <StorageProblem
          onRetry={() => {
            refreshSources();
            refreshGraph();
          }}
        />
      </Page>
    );
  }
  if (!AsyncResult.isSuccess(result)) {
    return (
      <Page title={t.sources.title} actions={addSource}>
        <div className="stack">
          <SkeletonPanel />
          <SkeletonPanel />
        </div>
      </Page>
    );
  }
  const records = sourceRecords(...result.value);
  const desk = onDesk(records, (record) => record.source);
  return (
    <Page
      title={t.sources.title}
      sub={records.length === 0 ? undefined : t.sources.counts(records.length, desk.length)}
      actions={addSource}
    >
      <div className="stack">
        <Desk records={desk} empty={records.length === 0} />
        <Courses sources={result.value[0]} />
        {records.length === 0 ? null : <Register records={records} />}
      </div>
    </Page>
  );
}

function Courses({ sources }: { readonly sources: ReadonlyArray<Source> }) {
  const t = useT();
  const files = AsyncResult.getOrElse(useAtomValue(courseFilesAtom), () => []);
  const courses = coursesOf(sources, files);
  if (courses.length === 0) return null;
  return (
    <Panel title={t.course.courses} initial="accent" meta={t.course.coursesMeta(courses.length)}>
      <div className="panel__body">
        <ul className="courses">
          {courses.map((course) => {
            const read = course.lessons.filter((lesson) => lesson.readingStep === "done").length;
            const teacher = [course.givenName, course.familyName].filter(Boolean).join(" ");
            const params = { courseName: course.name };
            return (
              <li key={course.key} className="courses__item">
                <Spine source={course} />
                <div>
                  <h3 className="courses__name">
                    <Link to="/courses/$courseName" params={params}>
                      {course.name}
                    </Link>
                  </h3>
                  <p className="courses__line">{teacher}</p>
                  <p className="courses__line">
                    {t.course.courseLine(
                      course.lessons.length,
                      read,
                      shelfOf(course.lessons, course.lessonsAWeek).next,
                    )}
                  </p>
                  <p className="courses__action">
                    <Link
                      to="/courses/$courseName"
                      params={params}
                      className="button button--small"
                      aria-label={t.course.courseLabel(course.name)}
                    >
                      {t.course.openCourse}
                    </Link>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}

const useRegisterFilters = () => {
  const [text, setText] = useState("");
  const [order, setOrder] = useState<RegisterOrder>("added");
  const [reading, setReading] = useState<ReadingFilter>("all");
  const [citation, setCitation] = useState<CitationFilter>("all");
  const clear = () => {
    setText("");
    setReading("all");
    setCitation("all");
  };
  return { text, setText, order, setOrder, reading, setReading, citation, setCitation, clear };
};

type RegisterFilterState = ReturnType<typeof useRegisterFilters>;

function Register({ records }: { readonly records: ReadonlyArray<SourceRecord> }) {
  const t = useT();
  const navigate = useNavigate();
  const { source: selectedId } = Route.useSearch();
  const ids = { find: useId(), order: useId(), reading: useId(), citation: useId() };
  const filters = useRegisterFilters();
  const { text, order, reading, citation } = filters;

  const locale = useLanguage();
  const matching = filterRecords(records, { text, reading, citation }, locale);
  const groups = groupRecords(matching, order, locale);
  const selected = records.find((record) => record.source.id === selectedId);
  const select = (id: string | null) =>
    void navigate({ to: "/sources", search: id === null ? {} : { source: id }, replace: true });

  return (
    <Panel
      title={t.sources.register}
      initial="accent"
      meta={
        matching.length === records.length
          ? t.sources.counts(records.length, 0)
          : t.sources.matching(matching.length, records.length)
      }
    >
      <form className="register-tools" role="search" onSubmit={(event) => event.preventDefault()}>
        <label className="sr-only" htmlFor={ids.find}>
          {t.sources.find}
        </label>
        <span className="register-tools__find">
          <Search className="register-tools__icon" aria-hidden="true" />
          <input
            id={ids.find}
            className="input"
            type="search"
            value={text}
            placeholder={t.sources.findPlaceholder}
            onChange={(event) => filters.setText(event.target.value)}
          />
        </span>
        <fieldset className="segmented">
          <legend className="sr-only">{t.sources.order}</legend>
          {ORDERS.map((option) => (
            <label key={option}>
              <input
                type="radio"
                name={ids.order}
                value={option}
                checked={order === option}
                onChange={() => filters.setOrder(option)}
              />
              <span>{t.sources.orders[option]}</span>
            </label>
          ))}
        </fieldset>
        <RegisterFilters ids={ids} filters={filters} />
        <SelectionHint selected={selected} onClear={() => select(null)} />
      </form>
      <RegisterGroups
        groups={groups}
        selected={selected}
        onSelect={select}
        onClearFilters={filters.clear}
      />
    </Panel>
  );
}

function RegisterFilters({
  ids,
  filters,
}: {
  readonly ids: { readonly reading: string; readonly citation: string };
  readonly filters: RegisterFilterState;
}) {
  const t = useT();
  const { reading, setReading, citation, setCitation } = filters;
  return (
    <div className="register-tools__filters">
      <label className="sr-only" htmlFor={ids.reading}>
        {t.sources.reading}
      </label>
      <span className="select">
        <select
          id={ids.reading}
          className="input"
          value={reading}
          onChange={(event) =>
            setReading(READING_FILTERS.find((option) => option === event.target.value) ?? "all")
          }
        >
          {READING_FILTERS.map((option) => (
            <option key={option} value={option}>
              {t.sources.readingFilters[option]}
            </option>
          ))}
        </select>
        <ChevronDown className="select__icon" aria-hidden="true" />
      </span>
      <label className="sr-only" htmlFor={ids.citation}>
        {t.sources.citation}
      </label>
      <span className="select">
        <select
          id={ids.citation}
          className="input"
          value={citation}
          onChange={(event) =>
            setCitation(CITATION_FILTERS.find((option) => option === event.target.value) ?? "all")
          }
        >
          {CITATION_FILTERS.map((option) => (
            <option key={option} value={option}>
              {t.sources.citationFilters[option]}
            </option>
          ))}
        </select>
        <ChevronDown className="select__icon" aria-hidden="true" />
      </span>
    </div>
  );
}

function SelectionHint({
  selected,
  onClear,
}: {
  readonly selected: SourceRecord | undefined;
  readonly onClear: () => void;
}) {
  const t = useT();
  return (
    <p className="register-tools__hint" role="status">
      {selected === undefined ? (
        t.sources.hint
      ) : (
        <>
          <span className="register-tools__edge" aria-hidden="true" />
          <span>{t.sources.hintSelected(selected.source.title, selected.linked.size)}</span>
          <button type="button" className="link-button" onClick={onClear}>
            {t.sources.clearSelection}
          </button>
        </>
      )}
    </p>
  );
}

function RegisterGroups({
  groups,
  selected,
  onSelect,
  onClearFilters,
}: {
  readonly groups: ReturnType<typeof groupRecords>;
  readonly selected: SourceRecord | undefined;
  readonly onSelect: (id: string | null) => void;
  readonly onClearFilters: () => void;
}) {
  const t = useT();
  const groupLabel = (key: RegisterGroupKey, n: number) =>
    key.kind === "month"
      ? t.sources.monthGroup(key.year, key.month, n)
      : t.sources.letterGroup(key.letter, n);
  if (groups.length === 0) {
    return (
      <div className="panel__body">
        <p className="empty">{t.sources.nothingFound}</p>
        <p style={{ marginTop: 10 }}>
          <button type="button" className="link-button" onClick={onClearFilters}>
            {t.sources.clearFilters}
          </button>
        </p>
      </div>
    );
  }
  return (
    <div className="register-scroll">
      <table className="register">
        <caption className="sr-only">{t.sources.register}</caption>
        <thead>
          <tr>
            <th scope="col">{t.sources.columns.call}</th>
            <th scope="col">{t.sources.columns.title}</th>
            <th scope="col">{t.sources.columns.reading}</th>
            <th scope="col" className="register__num">
              {t.sources.columns.notes}
            </th>
            <th scope="col" className="register__num">
              {t.sources.columns.located}
            </th>
            <th scope="col">{t.sources.columns.links}</th>
            <th scope="col">{t.sources.columns.citation}</th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.id}>
            <tr className="register__group">
              <th scope="rowgroup" colSpan={7}>
                {groupLabel(group.key, group.records.length)}
              </th>
            </tr>
            {group.records.map((record) => (
              <RegisterRow
                key={record.source.id}
                record={record}
                selected={selected}
                onSelect={onSelect}
              />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function RegisterRow({
  record,
  selected,
  onSelect,
}: {
  readonly record: SourceRecord;
  readonly selected: SourceRecord | undefined;
  readonly onSelect: (id: string | null) => void;
}) {
  const t = useT();
  const { source } = record;
  const isSelected = selected?.source.id === source.id;
  const shared = isSelected ? undefined : selected?.linked.get(source.id);
  return (
    <tr
      className="register__row"
      data-selected={isSelected ? "" : undefined}
      data-linked={shared === undefined ? undefined : ""}
    >
      <td>
        <CallNumber source={source} />
      </td>
      <th scope="row" className="register__title">
        <Link to="/sources/$sourceId" params={{ sourceId: source.id }}>
          {source.title}
        </Link>{" "}
        <span className="register__author">{authorOf(record)}</span>
      </th>
      <td>
        <ReadingMarks
          step={source.readingStep}
          start={source.readingStart}
          kind={source.kind}
          labelled
        />
      </td>
      <td className="register__num">{record.notes}</td>
      <td className="register__num">
        {record.notes === 0 ? (
          <span className="register__none">
            <span aria-hidden="true">–</span>
            <span className="sr-only">{t.sources.noNotes}</span>
          </span>
        ) : (
          t.sources.located(record.located, record.notes)
        )}
      </td>
      <LinksCell
        record={record}
        selected={selected}
        isSelected={isSelected}
        shared={shared}
        onToggle={() => onSelect(isSelected ? null : source.id)}
      />
      <td>
        {record.missing.length === 0 ? (
          <span className="register__ready">
            <Check className="register__cite-icon" aria-hidden="true" />
            {t.sources.ready}
          </span>
        ) : (
          <span className="register__missing">
            <TriangleAlert className="register__cite-icon" aria-hidden="true" />
            {t.sources.missing(record.missing)}
          </span>
        )}
      </td>
    </tr>
  );
}

function LinksCell({
  record,
  selected,
  isSelected,
  shared,
  onToggle,
}: {
  readonly record: SourceRecord;
  readonly selected: SourceRecord | undefined;
  readonly isSelected: boolean;
  readonly shared: number | undefined;
  readonly onToggle: () => void;
}) {
  const t = useT();
  const { source } = record;
  return (
    <td>
      {record.linked.size === 0 ? (
        <span className="register__none">{t.sources.standsAlone}</span>
      ) : (
        <button
          type="button"
          className="register__links"
          aria-pressed={isSelected}
          onClick={onToggle}
        >
          {shared === undefined || selected === undefined ? (
            <>
              {t.sources.linkedSources(record.linked.size)}
              <span className="sr-only"> {t.sources.showLinks(source.title)}</span>
            </>
          ) : (
            <>
              <span aria-hidden="true">{t.sources.shared(shared)}</span>
              <span className="sr-only">{t.sources.sharedWith(shared, selected.source.title)}</span>
            </>
          )}
        </button>
      )}
    </td>
  );
}
