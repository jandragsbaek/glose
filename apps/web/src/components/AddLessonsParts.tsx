import { Link } from "@tanstack/react-router";
import { CircleAlert, FolderOpen } from "lucide-react";
import type { RefObject } from "react";

import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import type { Say } from "./CourseFields.tsx";
import { type Lesson, LessonTable } from "./LessonTable.tsx";
import { DropZone, focusAfterRender, FormFoot } from "./textImport.tsx";

interface FilesView {
  readonly choosing: boolean;
  readonly skipped: number;
  readonly fileProblem: { readonly say: Say } | null;
  readonly reading: boolean;
  readonly onFiles: (pending: Promise<ReadonlyArray<File>>) => Promise<void>;
  readonly cancelRead: () => void;
  readonly setChoosing: (choosing: boolean) => void;
  readonly setFileProblem: (problem: { readonly say: Say } | null) => void;
}

interface WayInRefs {
  readonly wayInRef: RefObject<HTMLDivElement | null>;
  readonly folderRef: RefObject<HTMLInputElement | null>;
  readonly filesRef: RefObject<HTMLInputElement | null>;
  readonly chooseRef: RefObject<HTMLButtonElement | null>;
  readonly anotherRef: RefObject<HTMLButtonElement | null>;
}

function FilesStatus({ files }: { readonly files: FilesView }) {
  const t = useT();
  if (files.fileProblem !== null) {
    return (
      <span className="field__error">
        <CircleAlert className="field__error-icon" aria-hidden="true" />
        {files.fileProblem.say(t)}
      </span>
    );
  }
  return files.reading ? <span className="form-status">{t.lessons.reading}</span> : null;
}

function LessonsDrop({
  refs,
  files,
  busy,
  describedBy,
  count,
}: {
  readonly refs: WayInRefs;
  readonly files: FilesView;
  readonly busy: boolean;
  readonly describedBy: string | undefined;
  readonly count: number;
}) {
  const t = useT();
  const { folderRef, filesRef, chooseRef, anotherRef } = refs;
  return (
    <DropZone onFiles={(pending) => void files.onFiles(pending)} hint={t.lessons.dropHint}>
      <button
        ref={chooseRef}
        type="button"
        className="button button--primary"
        disabled={busy}
        aria-describedby={describedBy}
        onClick={() => folderRef.current?.click()}
      >
        <FolderOpen className="button__icon" aria-hidden="true" />
        {t.lessons.chooseFolder}
      </button>
      <button
        type="button"
        className="button button--quiet"
        disabled={busy}
        onClick={() => filesRef.current?.click()}
      >
        {t.lessons.chooseFiles}
      </button>
      {count > 0 ? (
        <button
          type="button"
          className="button button--quiet"
          disabled={busy}
          onClick={() => {
            files.cancelRead();
            files.setChoosing(false);
            files.setFileProblem(null);
            focusAfterRender(anotherRef);
          }}
        >
          {t.lessons.keep(count)}
        </button>
      ) : null}
    </DropZone>
  );
}

function LessonsChosen({
  anotherRef,
  from,
  count,
  disabled,
  onAnother,
}: {
  readonly anotherRef: RefObject<HTMLButtonElement | null>;
  readonly from: string | null;
  readonly count: number;
  readonly disabled: boolean;
  readonly onAnother: () => void;
}) {
  const t = useT();
  return (
    <div className="add-text__chosen">
      <FolderOpen className="add-text__icon" aria-hidden="true" />
      <div className="add-text__file">
        <p className="add-text__name">{from ?? t.lessons.someFiles(count)}</p>
        {from === null ? null : <p className="add-text__meta">{t.lessons.count(count)}</p>}
      </div>
      <button
        ref={anotherRef}
        type="button"
        className="button button--small"
        disabled={disabled}
        onClick={onAnother}
      >
        {t.lessons.another}
      </button>
    </div>
  );
}

interface WayInProps {
  readonly refs: WayInRefs;
  readonly fileProblemId: string;
  readonly files: FilesView;
  readonly busy: boolean;
  readonly anotherLocked: boolean;
  readonly count: number;
  readonly from: string | null;
}

export function LessonsWayIn(props: WayInProps) {
  const { refs, fileProblemId, files, busy, anotherLocked, count, from } = props;
  const t = useT();
  const { wayInRef, folderRef, filesRef, chooseRef, anotherRef } = refs;
  const pick = (input: HTMLInputElement) => {
    void files.onFiles(Promise.resolve([...(input.files ?? [])]));
    input.value = "";
  };
  return (
    <div ref={wayInRef} className="panel__body">
      <input
        ref={folderRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        multiple
        {...({ webkitdirectory: "" } as Record<string, string>)}
        onChange={(event) => pick(event.currentTarget)}
      />
      <input
        ref={filesRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        multiple
        accept=".md,.markdown,.mdown,.txt,text/markdown"
        onChange={(event) => pick(event.currentTarget)}
      />
      {count === 0 || files.choosing ? (
        <LessonsDrop
          refs={refs}
          files={files}
          busy={busy}
          describedBy={files.fileProblem === null ? undefined : fileProblemId}
          count={count}
        />
      ) : (
        <LessonsChosen
          anotherRef={anotherRef}
          from={from}
          count={count}
          disabled={anotherLocked}
          onAnother={() => {
            files.setChoosing(true);
            focusAfterRender(chooseRef);
          }}
        />
      )}
      <p role="status" className="add-text__status" id={fileProblemId}>
        <FilesStatus files={files} />
      </p>
      {files.skipped === 0 ? null : (
        <p className="field__hint add-lessons__skipped">{t.lessons.skippedFiles(files.skipped)}</p>
      )}
    </div>
  );
}

interface Counts {
  readonly lessons: number;
  readonly added: number;
  readonly toAdd: number;
}

interface FootProps {
  readonly run: {
    readonly problem: { readonly say: Say } | null;
    readonly progress: { readonly done: number; readonly all: number } | null;
    readonly finished: boolean;
  };
  readonly counts: Counts;
  readonly busy: boolean;
  readonly reading: boolean;
  readonly showDrop: boolean;
  readonly courseName: string;
  readonly submitRef: RefObject<HTMLButtonElement | null>;
  readonly openRef: RefObject<HTMLAnchorElement | null>;
}

const footStatus = (props: FootProps, t: Messages) => {
  const { counts } = props;
  const { progress, finished } = props.run;
  if (progress !== null) {
    return t.lessons.adding(Math.min(progress.done + 1, progress.all), progress.all);
  }
  return finished ? t.lessons.done(counts.added, counts.lessons - counts.added) : null;
};

const submitLabel = (props: FootProps, t: Messages) => {
  if (props.busy) return t.importText.adding;
  const { toAdd } = props.counts;
  return props.run.finished ? t.lessons.retry(toAdd) : t.lessons.submit(toAdd);
};

function SubmitLessons(props: FootProps) {
  const { counts, reading, busy, showDrop, submitRef } = props;
  const t = useT();
  if (counts.lessons === 0) {
    return (
      <button type="submit" className="button" disabled={reading}>
        {t.lessons.submitAny}
      </button>
    );
  }
  if (counts.toAdd === 0) return null;
  return (
    <button
      ref={submitRef}
      type="submit"
      className={showDrop ? "button" : "button button--primary"}
      disabled={busy || reading}
    >
      {submitLabel(props, t)}
    </button>
  );
}

function FootLinks({ busy, run, counts, courseName, openRef }: FootProps) {
  const t = useT();
  const { finished } = run;
  if (busy) {
    return (
      <button type="button" className="button button--quiet" disabled>
        {t.addSource.cancel}
      </button>
    );
  }
  if (finished && counts.added > 0) {
    return (
      <>
        <Link
          ref={openRef}
          to="/courses/$courseName"
          params={{ courseName }}
          className={counts.toAdd > 0 ? "button" : "button button--primary"}
        >
          {t.course.openCourse}
        </Link>
        <Link to="/sources" className="button button--quiet">
          {t.lessons.seeSources}
        </Link>
      </>
    );
  }
  return (
    <Link to="/sources" className="button button--quiet">
      {t.addSource.cancel}
    </Link>
  );
}

export function LessonsFoot(props: FootProps) {
  const t = useT();
  return (
    <FormFoot
      problem={props.run.problem === null ? null : props.run.problem.say(t)}
      status={footStatus(props, t)}
    >
      <SubmitLessons {...props} />
      <FootLinks {...props} />
    </FormFoot>
  );
}

function PartProblems({
  id,
  lines,
}: {
  readonly id: string;
  readonly lines: ReadonlyArray<string>;
}) {
  return (
    <div aria-live="polite" className="add-lessons__part-problem" id={id}>
      {lines.map((line) => (
        <p key={line} className="field__error">
          <CircleAlert className="field__error-icon" aria-hidden="true" />
          {line}
        </p>
      ))}
    </div>
  );
}

export function LessonsTable({
  lessons,
  checks,
  problemId,
  busy,
  onChange,
}: {
  readonly lessons: ReadonlyArray<Lesson>;
  readonly checks: {
    readonly taken: (part: string) => boolean;
    readonly clashes: ReadonlySet<string>;
    readonly partProblems: ReadonlyArray<string>;
    readonly held: (lesson: Lesson) => boolean;
  };
  readonly problemId: string;
  readonly busy: boolean;
  readonly onChange: (key: string, patch: Partial<Lesson>) => void;
}) {
  return (
    <>
      {lessons.length === 0 ? null : (
        <LessonTable
          lessons={lessons}
          taken={checks.taken}
          clashes={checks.clashes}
          problemId={problemId}
          busy={busy}
          held={checks.held}
          onChange={onChange}
        />
      )}
      <PartProblems id={problemId} lines={checks.partProblems} />
    </>
  );
}
