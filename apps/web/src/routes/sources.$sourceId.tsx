import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import type { Source } from "@glose/contracts";
import { createFileRoute, Link } from "@tanstack/react-router";
import * as Exit from "effect/Exit";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { type ReactNode, useId, useState } from "react";

import { Extraction } from "../components/Extraction.tsx";
import { Probe } from "../components/Probe.tsx";
import { PassagesLink, PassagesStage } from "../components/Passages.tsx";
import { PersonProposal } from "../components/PersonProposal.tsx";
import { Reader } from "../components/Reader.tsx";
import { ReadingStart } from "../components/ReadingStart.tsx";
import { SourceMenu } from "../components/SourceMenu.tsx";
import { StepBar } from "../components/StepBar.tsx";
import { VideoNotes, Watch } from "../components/Watch.tsx";
import {
  CallNumber,
  Notice,
  Page,
  PageMenu,
  Panel,
  SkeletonPanel,
  Spine,
  StorageProblem,
} from "../components/ui.tsx";
import { authorOf, peopleIn, personOfSource } from "../domain/person.ts";
import { asksWhereToStart, missingDetails, wordCount } from "../domain/source.ts";
import { videoIdOf, youtubeAt } from "../domain/video.ts";
import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { graphAtom, saveFreeTextAtom, sourceAtom, useSourcePageRefresh } from "../state/vault.ts";

interface SourceSearch {
  readonly text?: 1;
  readonly p?: number;
  readonly watch?: 1;
  readonly t?: number;
  readonly passages?: 1;
}

export const Route = createFileRoute("/sources/$sourceId")({
  component: ReadingStage,
  validateSearch: (search: Record<string, unknown>): SourceSearch => {
    const p = Number(search["p"]);
    const at = Number(search["t"]);
    return {
      ...(search["text"] === 1 || search["text"] === "1" ? { text: 1 as const } : {}),
      ...(Number.isInteger(p) && p > 0 ? { p } : {}),
      ...(search["watch"] === 1 || search["watch"] === "1" ? { watch: 1 as const } : {}),
      ...(search["passages"] === 1 || search["passages"] === "1" ? { passages: 1 as const } : {}),
      ...(search["t"] !== undefined && Number.isInteger(at) && at >= 0 ? { t: at } : {}),
    };
  },
});

function ReadingStage() {
  const t = useT();
  useSourcePageRefresh();
  const { sourceId } = Route.useParams();
  const result = useAtomValue(sourceAtom(sourceId));
  const refresh = useAtomRefresh(sourceAtom(sourceId));
  return AsyncResult.matchWithError(result, {
    onInitial: () => (
      <Page title={t.steps.label}>
        <SkeletonPanel />
      </Page>
    ),
    onError: (error) =>
      error._tag === "SourceNotFound" ? (
        <Page title={t.errors.notFoundTitle}>
          <p className="empty">{t.errors.sourceNotFound}</p>
          <p style={{ marginTop: 16 }}>
            <Link to="/" className="button">
              {t.errors.backToToday}
            </Link>
          </p>
        </Page>
      ) : (
        <Page title={t.steps.label}>
          <StorageProblem onRetry={refresh} />
        </Page>
      ),
    onDefect: () => (
      <Page title={t.steps.label}>
        <StorageProblem onRetry={refresh} />
      </Page>
    ),
    onSuccess: ({ value }) => (
      <PageMenu value={<SourceMenu source={value} />}>
        <SourceView key={value.id} source={value} />
      </PageMenu>
    ),
  });
}

const whereOf = (source: Source, t: Messages): string | null => {
  if (source.kind === "lesson") {
    return [source.container, source.part === null ? null : t.lessonPart(source.part)]
      .filter(Boolean)
      .join(", ");
  }
  if (source.kind === "article") return source.container ?? t.kinds.one.article;
  if (source.kind === "video") return source.container ?? t.kinds.one.video;
  return null;
};

const whereNode = (source: Source, t: Messages): ReactNode => {
  if (source.kind === "lesson" && source.container !== null) {
    return (
      <span className="page-head__where">
        <Link
          to="/courses/$courseName"
          params={{ courseName: source.container }}
          search={source.part === null ? {} : { day: source.part }}
          className="page-head__crumb"
        >
          {source.container}
        </Link>
        {source.part === null ? null : `, ${t.lessonPart(source.part)}`}
      </span>
    );
  }
  const where = whereOf(source, t);
  return where === null || where === "" ? null : <span className="page-head__where">{where}</span>;
};

const extractionActions = (source: Source, t: Messages): ReactNode => {
  if (source.hasText) {
    return (
      <Link
        to="/sources/$sourceId"
        params={{ sourceId: source.id }}
        search={{ text: 1 }}
        className="button button--quiet"
      >
        {t.reader.readText}
      </Link>
    );
  }
  if (source.kind === "video") {
    return (
      <Link
        to="/sources/$sourceId"
        params={{ sourceId: source.id }}
        search={{ watch: 1 }}
        className="button button--quiet"
      >
        {t.watch.watchVideo}
      </Link>
    );
  }
  if (source.kind === "book") return <PassagesLink source={source} />;
  return undefined;
};

const stepStage = (source: Source, sub: ReactNode, t: Messages): ReactNode => {
  const sourcePanels = (
    <div className="columns">
      {source.kind === "video" ? <VideoNotes source={source} /> : <FreeText source={source} />}
      <Details source={source} />
    </div>
  );
  if (source.readingStep === "probe") {
    return <Probe source={source} sub={sub} sourcePanels={sourcePanels} />;
  }
  if (source.readingStep !== "free-text") {
    return (
      <Page title={source.title} sub={sub} fill flush actions={extractionActions(source, t)}>
        <Extraction source={source} sourcePanels={sourcePanels} />
      </Page>
    );
  }
  if (asksWhereToStart(source)) {
    return (
      <Page title={source.title} sub={sub}>
        <div className="columns">
          <ReadingStart source={source} />
          <Details source={source} />
        </div>
      </Page>
    );
  }
  return (
    <Page
      title={source.title}
      sub={sub}
      actions={source.kind === "book" ? <PassagesLink source={source} /> : undefined}
    >
      <div className="columns">
        <div className="stack">
          <StepBar source={source} />
          <FreeText source={source} />
        </div>
        <div className="stack">
          <Details source={source} />
        </div>
      </div>
    </Page>
  );
};

function SourceView({ source }: { readonly source: Source }) {
  const t = useT();
  const search = Route.useSearch();
  const author = [source.givenName, source.familyName].filter(Boolean).join(" ");
  const sub = (
    <span className="button-row">
      <AuthorName source={source} name={author} />
      {whereNode(source, t)}
      <CallNumber source={source} />
    </span>
  );
  if (source.hasText && (source.readingStep === "read" || search.text === 1)) {
    return <Reader source={source} sub={sub} focus={search.p ?? null} />;
  }
  if (source.kind === "book" && (source.readingStep === "passages" || search.passages === 1)) {
    return <PassagesStage source={source} sub={sub} />;
  }
  if (
    source.kind === "video" &&
    (source.readingStep === "free-text" || search.watch === 1 || search.t !== undefined)
  ) {
    return <Watch source={source} sub={sub} start={search.t ?? 0} />;
  }
  return stepStage(source, sub, t);
}

type SaveState = "idle" | "saving" | "saved" | "failed";

function AuthorName({ source, name }: { readonly source: Source; readonly name: string }) {
  const graph = useAtomValue(graphAtom);
  if (!AsyncResult.isSuccess(graph)) return <span>{name}</span>;
  const person = personOfSource(source, peopleIn(graph.value));
  if (person === null) {
    return (
      <span className="page-head__author">
        <span>{name}</span>
        <PersonProposal author={authorOf(source)} inline />
      </span>
    );
  }
  return (
    <Link
      to="/people/$personName"
      params={{ personName: person.id }}
      search={{}}
      className="page-head__crumb"
    >
      {person.title}
    </Link>
  );
}

const freeTextHint = (source: Source, inFreeText: boolean, t: Messages): string => {
  if (inFreeText) return t.reading.freeTextHint;
  return source.readingStart === "probe" || source.readingStart === "catch-up"
    ? t.reading.anytime
    : t.reading.finished;
};

const saveStatus = (state: SaveState, dirty: boolean, t: Messages): string | null => {
  if (state === "saving") return t.reading.saving;
  if (dirty) return t.reading.unsaved;
  if (state === "saved") return t.reading.saved;
  return null;
};

function FreeText({ source }: { readonly source: Source }) {
  const t = useT();
  const textId = useId();
  const hintId = useId();
  const [text, setText] = useState(source.freeText);
  const [state, setState] = useState<SaveState>("idle");
  const saveFreeText = useAtomSet(saveFreeTextAtom, { mode: "promiseExit" });
  const dirty = text !== source.freeText;
  const inFreeText = source.readingStep === "free-text";

  const save = async (finish: boolean) => {
    setState("saving");
    const exit = await saveFreeText({ id: source.id, freeText: text, finish });
    setState(Exit.isSuccess(exit) ? "saved" : "failed");
  };

  return (
    <Panel title={t.reading.freeText} initial="rubric" meta={t.steps.words(wordCount(text))}>
      <div className="panel__body field">
        <p className="field__hint" id={hintId}>
          {freeTextHint(source, inFreeText, t)}
        </p>
        <label className="sr-only" htmlFor={textId}>
          {t.reading.freeTextLabel}
        </label>
        <textarea
          className="textarea"
          id={textId}
          aria-describedby={hintId}
          value={text}
          autoFocus={inFreeText && source.readingStart === "write" && source.freeText === ""}
          onChange={(event) => {
            setText(event.target.value);
            if (state === "saved") setState("idle");
          }}
          spellCheck
        />
        {state === "failed" ? (
          <Notice tone="error" title={t.errors.storage}>
            <p>{t.errors.storageRecovery}</p>
          </Notice>
        ) : null}
        <div className="button-row" style={{ marginTop: 8 }}>
          {inFreeText ? (
            <button
              type="button"
              className="button button--primary"
              disabled={state === "saving"}
              onClick={() => void save(true)}
            >
              {text.trim() === "" ? t.reading.skip : t.reading.finish}
            </button>
          ) : null}
          <button
            type="button"
            className="button"
            disabled={!dirty || state === "saving"}
            onClick={() => void save(false)}
          >
            {t.reading.save}
          </button>
          <span className="status" role="status">
            {saveStatus(state, dirty, t)}
          </span>
        </div>
      </div>
    </Panel>
  );
}

const detailRows = (source: Source, t: Messages): ReadonlyArray<readonly [string, ReactNode]> => {
  const author = [source.familyName, source.givenName].filter(Boolean).join(", ");
  if (source.kind !== "video") {
    return [
      [t.source.fields.author, author],
      [t.source.fields.title, source.title],
      [t.source.fields.firstPublished, source.firstPublished],
      [t.source.fields.publisher, source.publisher],
      [t.source.fields.edition, source.edition],
      [t.source.fields.editionYear, source.editionYear],
      [t.source.fields.translator, source.translator],
      [t.source.fields.file, t.source.fileName(source.id)],
    ];
  }
  const videoId = videoIdOf(source.url);
  return [
    [t.source.fields.speaker, author],
    [t.source.fields.title, source.title],
    [t.addVideo.year, source.firstPublished],
    [t.source.fields.channel, source.container],
    [
      t.source.fields.address,
      videoId === null ? (
        source.url
      ) : (
        <a
          key="address"
          href={youtubeAt(videoId)}
          target="_blank"
          rel="noreferrer"
          className="details__link"
        >
          {youtubeAt(videoId)}
        </a>
      ),
    ],
    [t.source.fields.file, t.source.fileName(source.id)],
  ];
};

function Details({ source }: { readonly source: Source }) {
  const t = useT();
  const missing = missingDetails(source);
  const rows = detailRows(source, t);
  return (
    <Panel title={t.source.details} initial="accent">
      <div className="panel__body">
        <div style={{ display: "flex", gap: 18, alignItems: "flex-start" }}>
          <Spine source={source} />
          <dl className="details">
            {rows
              .filter(([, value]) => value !== null)
              .map(([label, value]) => (
                <div key={label} style={{ display: "contents" }}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        </div>
      </div>
      {missing.length === 0 ? null : (
        <div className="panel__body">
          <Notice tone="warning" title={t.source.missingTitle}>
            <ul>
              {missing.map((detail) => (
                <li key={detail}>{t.source.missing[detail]}</li>
              ))}
            </ul>
            <p style={{ marginTop: 6 }}>{t.source.missingHowTo}</p>
          </Notice>
        </div>
      )}
    </Panel>
  );
}
