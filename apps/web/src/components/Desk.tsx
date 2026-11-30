import { Link } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";

import type { SourceRecord } from "../domain/register.ts";
import { wordCount } from "../domain/source.ts";
import { cuesOf, videoIdOf } from "../domain/video.ts";
import { useT } from "../i18n/I18n.tsx";
import { ReadingMarks } from "./ReadingMarks.tsx";
import { Panel, Spine } from "./ui.tsx";

export const authorOf = (record: SourceRecord) =>
  [record.source.givenName, record.source.familyName].filter(Boolean).join(" ");

export function Desk({
  records,
  empty,
}: {
  readonly records: ReadonlyArray<SourceRecord>;
  readonly empty: boolean;
}) {
  const t = useT();
  return (
    <Panel
      title={t.sources.desk}
      initial="rubric"
      meta={records.length === 0 ? undefined : t.sources.deskCount(records.length)}
    >
      <div className="panel__body">
        <DeskBody records={records} empty={empty} />
      </div>
    </Panel>
  );
}

function DeskBody({
  records,
  empty,
}: {
  readonly records: ReadonlyArray<SourceRecord>;
  readonly empty: boolean;
}) {
  const t = useT();
  if (empty) {
    return (
      <>
        <p className="empty empty--lead">{t.today.noSourceTitle}</p>
        <p className="empty">{t.today.noSourceBody}</p>
      </>
    );
  }
  if (records.length === 0) return <p className="empty">{t.sources.deskEmpty}</p>;
  return (
    <ul className="desk">
      {records.map((record) => (
        <DeskItem key={record.source.id} record={record} />
      ))}
    </ul>
  );
}

function DeskItem({ record }: { readonly record: SourceRecord }) {
  const t = useT();
  const { source } = record;
  if (source.readingStep === "done") return null;
  const params = { sourceId: source.id };
  return (
    <li className="desk__item">
      <Spine source={source} />
      <div className="desk__text">
        <h3 className="desk__title">
          <Link to="/sources/$sourceId" params={params}>
            {source.title}
          </Link>
        </h3>
        <p className="desk__author">{authorOf(record)}</p>
        <p className="desk__state">
          <ReadingMarks
            step={source.readingStep}
            start={source.readingStart}
            kind={source.kind}
            labelled={false}
          />
          {source.kind === "video" && source.readingStep === "free-text"
            ? t.watch.deskState(cuesOf(source.freeText, videoIdOf(source.url)).length)
            : t.sources.state(source.readingStep, wordCount(source.freeText), record.notes)}
        </p>
        {record.missing.length === 0 ? null : (
          <p className="inline-warning desk__missing">
            <TriangleAlert className="notice__icon" aria-hidden="true" />
            <span>
              {t.source.missingLine(record.missing.map((detail) => t.source.missingInline[detail]))}
            </span>
          </p>
        )}
        <p className="desk__action">
          <Link
            to="/sources/$sourceId"
            params={params}
            className="button button--primary button--small"
          >
            {source.readingStep === "read" && source.readingPlace === null
              ? t.today.startReading
              : t.today.continue[source.readingStep]}
          </Link>
        </p>
      </div>
    </li>
  );
}
