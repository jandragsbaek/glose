import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useState } from "react";

import { AddCourseDay, type DayDraft, NO_DRAFT, textOfFile } from "../components/AddCourseDay.tsx";
import { isMarkdownName } from "../domain/importText.ts";
import { CourseDay } from "../components/CourseDay.tsx";
import { CourseLeaf } from "../components/CourseLeaf.tsx";
import { CourseShelf } from "../components/CourseShelf.tsx";
import { CallNumber, Page, SkeletonPanel, StorageProblem } from "../components/ui.tsx";
import { type Course, courseNamed, shelfOf, weekDay } from "../domain/course.ts";
import { useT } from "../i18n/I18n.tsx";
import { courseFilesAtom } from "../state/courses.ts";
import { sourcesAtom } from "../state/vault.ts";

export const Route = createFileRoute("/courses/$courseName")({
  component: CoursePage,
  validateSearch: (
    search: Record<string, unknown>,
  ): { readonly day?: string; readonly course?: true } => {
    if (search["course"] === true || search["course"] === "true" || search["course"] === 1) {
      return { course: true };
    }
    const at = typeof search["day"] === "string" ? weekDay(search["day"]) : null;
    return at === null ? {} : { day: `${at.week}.${at.day}` };
  },
});

function CoursePage() {
  const t = useT();
  const { courseName } = Route.useParams();
  const sources = useAtomValue(sourcesAtom);
  const files = useAtomValue(courseFilesAtom);
  const refresh = useAtomRefresh(sourcesAtom);
  if (AsyncResult.isFailure(sources)) {
    return (
      <Page title={courseName}>
        <StorageProblem onRetry={refresh} />
      </Page>
    );
  }
  if (!AsyncResult.isSuccess(sources) || AsyncResult.isInitial(files)) {
    return (
      <Page title={courseName}>
        <div className="course">
          <SkeletonPanel />
          <SkeletonPanel />
        </div>
      </Page>
    );
  }
  const course = courseNamed(
    sources.value,
    courseName,
    AsyncResult.getOrElse(files, () => []),
  );
  if (course === undefined) {
    return (
      <Page title={courseName}>
        <p className="empty">{t.course.notFound}</p>
        <p className="course__back">
          <Link to="/sources" className="button">
            {t.course.backToSources}
          </Link>
        </p>
      </Page>
    );
  }
  return <CourseView course={course} />;
}

function useCourseDesk(course: Course) {
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const [preview, setPreview] = useState<number | null>(null);
  const open = search.course === true;
  const saved = shelfOf(course.lessons, course.lessonsAWeek);
  const shelf = open && preview !== null ? shelfOf(course.lessons, preview) : saved;
  const savedParts = new Set(saved.weeks.flatMap((week) => week.slots.map((one) => one.part)));
  const chosen = open ? "" : (search.day ?? saved.next);
  const slot = shelf.weeks.flatMap((week) => week.slots).find((one) => one.part === chosen);
  const lesson = slot?.lesson ?? null;
  const [draft, setDraft] = useState<DayDraft>(NO_DRAFT);
  const [said, setSaid] = useState<{ readonly part: string; readonly said: string } | null>(null);
  const notice = said !== null && said.part === chosen ? said.said : null;
  const read = course.lessons.filter((one) => one.readingStep === "done").length;
  const show = (part: string, words: string | null) => {
    setSaid(words === null ? null : { part, said: words });
    void navigate({ search: { day: part }, replace: true });
  };
  const choose = (part: string) => {
    const onShelf = savedParts.has(part) ? part : saved.next;
    setDraft(NO_DRAFT);
    setPreview(null);
    show(onShelf, null);
    return onShelf;
  };
  const openCourse = () => {
    setSaid(null);
    setPreview(null);
    void navigate({ search: { course: true }, replace: true });
  };
  return {
    open,
    saved,
    shelf,
    chosen,
    lesson,
    draft,
    setDraft,
    setPreview,
    notice,
    read,
    show,
    choose,
    openCourse,
  };
}

type CourseDesk = ReturnType<typeof useCourseDesk>;

function CourseView({ course }: { readonly course: Course }) {
  const t = useT();
  const desk = useCourseDesk(course);
  const { open, saved, shelf, chosen, read, show, choose, openCourse } = desk;
  const teacher = [course.givenName, course.familyName].filter(Boolean).join(" ");

  return (
    <Page
      title={course.name}
      sub={
        <span className="button-row">
          <Link to="/sources" className="page-head__crumb">
            {t.course.crumb}
          </Link>
          {teacher}
          <CallNumber source={course} />
          <span className="page-head__where">{t.course.sub(course.lessons.length, read)}</span>
        </span>
      }
      actions={
        <>
          <button
            type="button"
            className="button course__open"
            aria-pressed={open}
            onClick={() => {
              if (open) choose(saved.next);
              else openCourse();
            }}
          >
            {t.course.theCourse}
          </button>
          {chosen === saved.next ? null : (
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                choose(saved.next);
              }}
            >
              {t.course.addNext(saved.next)}
            </button>
          )}
        </>
      }
    >
      <div className="course">
        <CourseShelf
          shelf={shelf}
          chosen={chosen}
          onChoose={(part) => {
            choose(part);
          }}
          onDrop={(part, file) => {
            const onShelf = choose(part);
            if (isMarkdownName(file.name)) {
              void textOfFile(file).then((read) => desk.setDraft({ ...NO_DRAFT, ...read }));
            } else show(onShelf, t.course.dropOnlyText);
          }}
        />
        <CourseStage course={course} desk={desk} />
      </div>
    </Page>
  );
}

function CourseStage({ course, desk }: { readonly course: Course; readonly desk: CourseDesk }) {
  const { saved, shelf, chosen, lesson, draft, notice, show, choose } = desk;
  if (desk.open) {
    return (
      <CourseLeaf
        key={course.key}
        course={course}
        onPreview={desk.setPreview}
        onClose={() => {
          choose(saved.next);
        }}
      />
    );
  }
  if (lesson === null) {
    return (
      <AddCourseDay
        key={chosen}
        course={course}
        shelf={shelf}
        part={chosen}
        draft={draft}
        notice={notice}
        onDraft={desk.setDraft}
        onMove={show}
        onAdded={(part, words) => {
          desk.setDraft(NO_DRAFT);
          show(part, words);
        }}
      />
    );
  }
  return <CourseDay key={lesson.id} lesson={lesson} notice={notice} />;
}
