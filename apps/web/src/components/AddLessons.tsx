import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { type SubmitEvent, type RefObject, useId, useRef, useState } from "react";

import { partByOrder } from "../domain/importText.ts";
import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { importTextAtom, sourcesAtom } from "../state/vault.ts";
import {
  batchOf,
  courseProblems,
  type Found,
  FROM_FILES,
  lessonPayload,
  type Origins,
  partChecks,
  type PerWeekState,
  type Read,
  readLessons,
  withoutOrigin,
} from "./addLessonsBatch.ts";
import { LessonsFoot, LessonsTable, LessonsWayIn } from "./AddLessonsParts.tsx";
import {
  type Course,
  type CourseField,
  CourseFields,
  fillSaidOf,
  type FromFiles,
  type Say,
} from "./CourseFields.tsx";
import { isHeld } from "./lessonBatch.ts";
import { type Lesson, PerWeek } from "./LessonTable.tsx";
import { useLessonsAWeek } from "./lessonsAWeek.ts";
import { FillLine, focusAfterRender, focusFirstProblem, handCursorOn } from "./textImport.tsx";
import { Panel } from "./ui.tsx";

interface LessonRefs {
  readonly chooseRef: RefObject<HTMLButtonElement | null>;
  readonly anotherRef: RefObject<HTMLButtonElement | null>;
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly wayInRef: RefObject<HTMLDivElement | null>;
  readonly submitRef: RefObject<HTMLButtonElement | null>;
  readonly openRef: RefObject<HTMLAnchorElement | null>;
}

function useBusyFlag() {
  const busyRef = useRef(false);
  return {
    isBusy: () => busyRef.current,
    mark: (busy: boolean) => {
      busyRef.current = busy;
    },
  };
}

type BusyFlag = ReturnType<typeof useBusyFlag>;

function useWayRefs() {
  const folderRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const anotherRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const wayInRef = useRef<HTMLDivElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLAnchorElement>(null);
  return { folderRef, filesRef, chooseRef, anotherRef, formRef, wayInRef, submitRef, openRef };
}

function useCourseDraft() {
  const [course, setCourse] = useState<Course>({
    name: "",
    family: "",
    given: "",
    year: "",
    url: "",
  });
  const [origins, setOrigins] = useState<Origins>({});
  const [errors, setErrors] = useState<Partial<Record<CourseField, Say>>>({});
  const courseRef = useRef(course);
  const originsRef = useRef(origins);

  const writeCourse = (next: Course) => {
    courseRef.current = next;
    setCourse(next);
  };
  const writeOrigins = (next: Origins) => {
    originsRef.current = next;
    setOrigins(next);
  };
  const changeCourse = (key: CourseField) => (value: string) => {
    writeCourse({ ...courseRef.current, [key]: value });
    writeOrigins(withoutOrigin(originsRef.current, key));
    setErrors(({ [key]: _, ...rest }) => rest);
  };
  const replaceable = () => {
    const current = courseRef.current;
    const replace = FROM_FILES.filter(
      (key) => current[key].trim() === "" || originsRef.current[key] !== undefined,
    );
    return { current, replace };
  };
  const fill = (current: Course, replace: ReadonlyArray<FromFiles>, found: Found) => {
    writeCourse({
      ...current,
      ...Object.fromEntries(replace.map((key) => [key, found[key].value])),
    });
    writeOrigins(
      Object.fromEntries(
        replace.filter((key) => found[key].value !== "").map((key) => [key, found[key].origin]),
      ),
    );
    setErrors({});
  };
  return { course, origins, errors, setErrors, changeCourse, replaceable, fill };
}

type CourseDraft = ReturnType<typeof useCourseDraft>;

function useLessonList(perWeek: PerWeekState) {
  const [lessons, setLessons] = useState<ReadonlyArray<Lesson>>([]);
  const [from, setFrom] = useState<string | null>(null);

  const change = (key: string, patch: Partial<Lesson>) =>
    setLessons((current) =>
      current.map((lesson) => (lesson.key === key ? { ...lesson, ...patch } : lesson)),
    );
  const changePerWeek = (value: string) => {
    const week = perWeek.change(value);
    if (week === null) return;
    setLessons((current) =>
      current.map((lesson) =>
        lesson.partByName || lesson.state === "added"
          ? lesson
          : { ...lesson, part: partByOrder(lesson.order, week) },
      ),
    );
  };
  return { lessons, setLessons, from, setFrom, change, changePerWeek };
}

type LessonList = ReturnType<typeof useLessonList>;

function useRunState() {
  const [problem, setProblem] = useState<{ readonly say: Say } | null>(null);
  const [progress, setProgress] = useState<{ readonly done: number; readonly all: number } | null>(
    null,
  );
  const [finished, setFinished] = useState(false);
  return { problem, setProblem, progress, setProgress, finished, setFinished };
}

type RunState = ReturnType<typeof useRunState>;

interface Parts {
  readonly list: LessonList;
  readonly draft: CourseDraft;
  readonly run: RunState;
  readonly perWeek: PerWeekState;
  readonly refs: LessonRefs;
  readonly busy: BusyFlag;
}

function useFileReading({ list, draft, run, perWeek, refs, busy }: Parts) {
  const [choosing, setChoosing] = useState(false);
  const [skipped, setSkipped] = useState(0);
  const [fileProblem, setFileProblem] = useState<{ readonly say: Say } | null>(null);
  const [reading, setReading] = useState(false);
  const readRef = useRef(0);

  const take = (
    files: ReadonlyArray<File>,
    read: { readonly markdown: ReadonlyArray<File>; readonly read: Read },
  ) => {
    setSkipped(files.length - read.markdown.length);
    setFileProblem(null);
    run.setProblem(null);
    run.setFinished(false);
    setChoosing(false);
    const { current, replace } = draft.replaceable();
    const batch = batchOf(read, perWeek, {
      fromFiles: replace.includes("name"),
      typed: current.name,
    });
    list.setLessons(batch.lessons);
    list.setFrom(batch.folder);
    draft.fill(current, replace, batch.found);
    handCursorOn(refs.wayInRef.current, refs.anotherRef);
  };
  const onFiles = async (pending: Promise<ReadonlyArray<File>>) => {
    if (busy.isBusy()) return;
    const request = ++readRef.current;
    const current = () => request === readRef.current;
    setFileProblem(null);
    setReading(true);
    let files: ReadonlyArray<File>;
    let read;
    try {
      files = await pending;
      if (!current()) return;
      read = await readLessons(files);
    } catch {
      if (current()) setFileProblem({ say: (m) => m.importText.readFailed });
      return;
    } finally {
      if (current()) setReading(false);
    }
    if ("say" in read) {
      if (current()) setFileProblem(read);
      return;
    }
    if (!current() || busy.isBusy()) return;
    take(files, read);
  };
  const cancelRead = () => {
    readRef.current += 1;
    setReading(false);
  };
  return {
    choosing,
    setChoosing,
    skipped,
    fileProblem,
    setFileProblem,
    reading,
    onFiles,
    cancelRead,
  };
}

type FileReading = ReturnType<typeof useFileReading>;

function useSubmitLessons(
  parts: Parts & { readonly files: FileReading },
  checks: { readonly partProblems: ReadonlyArray<string>; readonly toAdd: ReadonlyArray<Lesson> },
  onSaving: (saving: boolean) => void,
) {
  const importText = useAtomSet(importTextAtom, { mode: "promiseExit" });
  const refreshSources = useAtomRefresh(sourcesAtom);
  const { list, draft, run, perWeek, refs, files, busy } = parts;
  const { course } = draft;

  const addEach = async (batch: ReadonlyArray<Lesson>) => {
    const all = batch.length;
    run.setProgress({ done: 0, all });
    const addFrom = async (index: number, missed: number, named: number) => {
      const lesson = batch[index];
      if (lesson === undefined) return { all, missed, named };
      run.setProgress({ done: index, all });
      const exit = await importText({ payload: lessonPayload(course, lesson) });
      if (Exit.isSuccess(exit)) {
        list.change(lesson.key, { state: "added", id: exit.value.id });
        return addFrom(index + 1, missed, named);
      }
      const error = Cause.findErrorOption(exit.cause);
      const nameTaken = Option.isSome(error) && error.value._tag === "SourceNameTaken";
      list.change(lesson.key, {
        state: nameTaken ? "named" : "failed",
        takenAs: nameTaken ? error.value.fileName : null,
      });
      return addFrom(index + 1, missed + 1, nameTaken ? named + 1 : named);
    };
    return addFrom(0, 0, 0);
  };

  return async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy.isBusy() || files.reading) return;
    if (files.choosing && list.lessons.length > 0) files.setChoosing(false);
    if (list.lessons.length === 0) {
      files.setFileProblem({ say: (m) => m.lessons.needFiles });
      focusAfterRender(refs.chooseRef);
      return;
    }
    const found = courseProblems(course);
    draft.setErrors(found);
    if (Object.keys(found).length > 0 || checks.partProblems.length > 0 || !perWeek.valid) {
      run.setProblem({ say: (m) => m.addSource.checkFields });
      focusFirstProblem(refs.formRef.current, "[data-held]");
      return;
    }
    run.setProblem(null);
    busy.mark(true);
    onSaving(true);
    const { all, missed, named } = await addEach(checks.toAdd);
    if (missed < all && !(await perWeek.saveFor(course.name.trim()))) {
      run.setProblem({ say: (m) => m.lessons.courseNotSaved });
    }
    busy.mark(false);
    onSaving(false);
    run.setProgress(null);
    run.setFinished(true);
    refreshSources();
    if (named > 0) {
      focusFirstProblem(refs.formRef.current);
    } else {
      focusAfterRender(
        missed > 0 ? [refs.submitRef, refs.openRef] : [refs.openRef, refs.submitRef],
      );
    }
  };
}

function useLessonChecks(list: LessonList, draft: CourseDraft, t: Messages) {
  const sources = AsyncResult.getOrElse(useAtomValue(sourcesAtom), () => []);
  const { lessons } = list;
  const { course } = draft;
  const taken = (part: string) =>
    sources.some(
      (source) =>
        source.kind === "lesson" &&
        source.container !== null &&
        source.container.toLowerCase() === course.name.trim().toLowerCase() &&
        source.part === part,
    );
  const { clashes, partProblems } = partChecks(lessons, t);
  const held = (lesson: Lesson) => isHeld(lesson, course);
  const toAdd = lessons.filter(
    (lesson) => lesson.state !== "added" && !held(lesson) && !taken(lesson.part),
  );
  const added = lessons.filter((lesson) => lesson.state === "added").length;
  return { taken, clashes, partProblems, held, toAdd, added };
}

function CourseDetails({
  draft,
  locked,
}: {
  readonly draft: CourseDraft;
  readonly locked: boolean;
}) {
  const t = useT();
  const fillSaid = fillSaidOf(draft.origins)?.(t) ?? null;
  return (
    <div className="panel__body add-source__fields">
      <div role="status" className="fill-status">
        {fillSaid === null ? null : <FillLine>{fillSaid}</FillLine>}
      </div>
      <CourseFields
        course={draft.course}
        origins={draft.origins}
        errors={draft.errors}
        locked={locked}
        onChange={draft.changeCourse}
      />
    </div>
  );
}

export function AddLessons({ onSaving }: { readonly onSaving: (saving: boolean) => void }) {
  const t = useT();
  const perWeek = useLessonsAWeek();
  const { folderRef, filesRef, chooseRef, anotherRef, formRef, wayInRef, submitRef, openRef } =
    useWayRefs();
  const busyFlag = useBusyFlag();
  const fileProblemId = useId();
  const partProblemId = useId();
  const refs: LessonRefs = { chooseRef, anotherRef, formRef, wayInRef, submitRef, openRef };
  const list = useLessonList(perWeek);
  const draft = useCourseDraft();
  const run = useRunState();
  const parts = { list, draft, run, perWeek, refs, busy: busyFlag };
  const files = useFileReading(parts);
  const checks = useLessonChecks(list, draft, t);
  const submit = useSubmitLessons({ ...parts, files }, checks, onSaving);
  const { lessons } = list;
  const { toAdd, added } = checks;
  const busy = run.progress !== null;
  const done = toAdd.length === 0 && !lessons.some(checks.held) && run.finished;
  const locked = busy || (lessons.length > 0 && done);

  return (
    <Panel title={t.lessons.course} initial="rubric">
      <form
        ref={formRef}
        className="add-source__form add-lessons"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <LessonsWayIn
          refs={{ wayInRef, folderRef, filesRef, chooseRef, anotherRef }}
          fileProblemId={fileProblemId}
          files={files}
          busy={busy}
          anotherLocked={locked || added > 0}
          count={lessons.length}
          from={list.from}
        />
        <CourseDetails draft={draft} locked={locked || added > 0} />
        <LessonsTable
          lessons={lessons}
          checks={checks}
          problemId={partProblemId}
          busy={busy}
          onChange={list.change}
        />
        {lessons.length === 0 ? null : (
          <PerWeek
            value={perWeek.value}
            locked={locked || added > 0}
            onChange={list.changePerWeek}
          />
        )}
        <LessonsFoot
          run={run}
          counts={{ lessons: lessons.length, added, toAdd: toAdd.length }}
          busy={busy}
          reading={files.reading}
          showDrop={lessons.length === 0 || files.choosing}
          courseName={draft.course.name.trim()}
          submitRef={submitRef}
          openRef={openRef}
        />
      </form>
    </Panel>
  );
}
