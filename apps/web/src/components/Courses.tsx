import { useAtomValue } from "@effect/atom-react";
import type { Source } from "@glose/contracts";
import { Link } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { coursesOf, shelfOf } from "../domain/course.ts";
import { useT } from "../i18n/I18n.tsx";
import { courseFilesAtom } from "../state/courses.ts";
import { Panel, Spine } from "./ui.tsx";

export function Courses({ sources }: { readonly sources: ReadonlyArray<Source> }) {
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
