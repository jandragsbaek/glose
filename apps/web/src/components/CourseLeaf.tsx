import { useAtomSet } from "@effect/atom-react";
import { DAYS_A_WEEK, MOST_LESSONS_A_WEEK } from "@glose/contracts";
import * as Exit from "effect/Exit";
import { CircleAlert, Minus, Plus } from "lucide-react";
import { type SubmitEvent, type RefObject, useId, useRef, useState } from "react";

import { type Course, weekDay } from "../domain/course.ts";
import { useT } from "../i18n/I18n.tsx";
import { COURSE_KEYS, saveCourseAtom } from "../state/courses.ts";
import { isLessonsAWeek } from "./LessonTable.tsx";
import { focusAfterRender, FormFoot } from "./textImport.tsx";
import { CallNumber, Panel } from "./ui.tsx";

function CourseData({ course }: { readonly course: Course }) {
  const t = useT();
  const teacher = [course.givenName, course.familyName].filter(Boolean).join(" ");
  return (
    <div className="panel__body">
      <dl className="course-leaf__data">
        <dt>{t.course.nameLabel}</dt>
        <dd>{course.name}</dd>
        <dt>{t.course.teacherLabel}</dt>
        <dd>{teacher}</dd>
        {course.firstPublished === null ? null : (
          <>
            <dt>{t.course.yearLabel}</dt>
            <dd>{course.firstPublished}</dd>
          </>
        )}
        {course.url === null ? null : (
          <>
            <dt>{t.course.addressLabel}</dt>
            <dd>
              <a
                href={/^https?:\/\//iu.test(course.url) ? course.url : `https://${course.url}`}
                target="_blank"
                rel="noreferrer"
              >
                {course.url.replace(/^https?:\/\//u, "")}
              </a>
            </dd>
          </>
        )}
      </dl>
      <p className="course__hint course-leaf__from">{t.course.fromLessons}</p>
    </div>
  );
}

function WeekStepper({
  id,
  inputRef,
  value,
  invalid,
  busy,
  current,
  onChange,
}: {
  readonly id: string;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly value: string;
  readonly invalid: boolean;
  readonly busy: boolean;
  readonly current: number;
  readonly onChange: (next: string) => void;
}) {
  const t = useT();
  const step = (by: number) =>
    onChange(String(Math.min(MOST_LESSONS_A_WEEK, Math.max(1, current + by))));
  return (
    <div className="course-leaf__stepper">
      <button
        type="button"
        className="button button--small"
        aria-label={t.course.fewer}
        disabled={busy || current <= 1}
        onClick={() => step(-1)}
      >
        <Minus className="button__icon" aria-hidden="true" />
      </button>
      <input
        ref={inputRef}
        id={id}
        className="input course-leaf__number"
        value={value}
        inputMode="numeric"
        disabled={busy}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="button button--small"
        aria-label={t.course.more}
        disabled={busy || current >= MOST_LESSONS_A_WEEK}
        onClick={() => step(1)}
      >
        <Plus className="button__icon" aria-hidden="true" />
      </button>
    </div>
  );
}

function WeekHints({
  id,
  invalid,
  course,
  shown,
}: {
  readonly id: string;
  readonly invalid: boolean;
  readonly course: Course;
  readonly shown: number | null;
}) {
  const t = useT();
  const highest = Math.max(0, ...course.lessons.map((lesson) => weekDay(lesson.part)?.day ?? 0));
  return (
    <div id={`${id}-hint`} className="course-leaf__hints">
      {invalid ? (
        <p className="field__error">
          <CircleAlert className="field__error-icon" aria-hidden="true" />
          {t.lessons.perWeekInvalid(MOST_LESSONS_A_WEEK)}
        </p>
      ) : (
        <p className="field__hint">{t.course.lessonsAWeekHint}</p>
      )}
      {course.lessonsAWeek === null ? <p className="field__hint">{t.course.notSavedYet}</p> : null}
      {shown !== null && highest > shown ? (
        <p className="field__hint">{t.course.widerWeek(highest)}</p>
      ) : (
        <p className="field__hint">{t.course.keepDays}</p>
      )}
    </div>
  );
}

function useLessonsAWeek(course: Course, onPreview: (lessonsAWeek: number | null) => void) {
  const saved = course.lessonsAWeek ?? DAYS_A_WEEK;
  const [value, setValue] = useState(String(saved));
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = isLessonsAWeek(value) ? Number(value) : null;

  const change = (next: string) => {
    setValue(next);
    setInvalid(false);
    setStatus(null);
    setProblem(null);
    onPreview(isLessonsAWeek(next) ? Number(next) : null);
  };
  return {
    saved,
    value,
    invalid,
    setInvalid,
    busy,
    setBusy,
    status,
    setStatus,
    problem,
    setProblem,
    shown,
    change,
  };
}

export function CourseLeaf({
  course,
  onPreview,
  onClose,
}: {
  readonly course: Course;
  readonly onPreview: (lessonsAWeek: number | null) => void;
  readonly onClose: () => void;
}) {
  const t = useT();
  const save = useAtomSet(saveCourseAtom, { mode: "promiseExit" });
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const week = useLessonsAWeek(course, onPreview);
  const { saved, value, invalid, busy, status, problem, shown, change } = week;
  const unchanged = shown === saved && course.lessonsAWeek !== null;

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    if (shown === null) {
      week.setInvalid(true);
      focusAfterRender(inputRef);
      return;
    }
    week.setBusy(true);
    week.setProblem(null);
    const exit = await save({
      payload: { name: course.name, lessonsAWeek: shown },
      reactivityKeys: COURSE_KEYS.courses,
    });
    week.setBusy(false);
    if (Exit.isFailure(exit)) {
      week.setProblem(t.course.saveFailed);
      return;
    }
    week.setStatus(t.course.saved);
  };

  return (
    <Panel title={t.course.theCourse} initial="accent" meta={<CallNumber source={course} />}>
      <form className="course-leaf" onSubmit={(event) => void submit(event)} noValidate>
        <CourseData course={course} />
        <div className="panel__body course-leaf__week">
          <label className="field__label" htmlFor={id}>
            {t.course.lessonsAWeek}
          </label>
          <WeekStepper
            id={id}
            inputRef={inputRef}
            value={value}
            invalid={invalid}
            busy={busy}
            current={shown ?? saved}
            onChange={change}
          />
          <WeekHints id={id} invalid={invalid} course={course} shown={shown} />
        </div>
        <FormFoot problem={problem} status={busy ? t.course.saving : (status ?? undefined)}>
          <button type="submit" className="button button--primary" disabled={busy || unchanged}>
            {t.course.saveCourse}
          </button>
          <button type="button" className="button button--quiet" disabled={busy} onClick={onClose}>
            {t.course.close}
          </button>
        </FormFoot>
      </form>
    </Panel>
  );
}
