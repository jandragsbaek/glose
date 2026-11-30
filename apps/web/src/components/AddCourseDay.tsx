import { useAtomRefresh, useAtomSet } from "@effect/atom-react";
import { BOOK_TEXT_DETAILS, courseVideoExtension, type ImportText } from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import {
  type SubmitEvent as ReactSubmitEvent,
  type RefObject,
  useId,
  useRef,
  useState,
} from "react";

import { type Course, type Shelf, slotAfter } from "../domain/course.ts";
import { isMarkdownName, lessonTitle, partFromName } from "../domain/importText.ts";
import { useT } from "../i18n/I18n.tsx";
import { uploadCourseVideo } from "../state/courseVideo.ts";
import { importTextAtom, sourcesAtom } from "../state/vault.ts";
import { ChooseText, ChosenText, PasteText } from "./AddCourseDayText.tsx";
import { focusAfterRender, focusFirstProblem, FormFoot, TextField } from "./textImport.tsx";
import { Panel } from "./ui.tsx";
import { NO_VIDEO, VideoFields, type VideoDraft, videoLinkOf } from "./VideoFields.tsx";

interface DayText {
  readonly name: string | null;
  readonly markdown: string;
}

export interface DayDraft {
  readonly text: DayText | null;
  readonly title: string;
  readonly empty: boolean;
  readonly video: VideoDraft;
}

export const NO_DRAFT: DayDraft = { text: null, title: "", empty: false, video: NO_VIDEO };

export const textOfFile = async (
  file: File,
): Promise<Pick<DayDraft, "text" | "title" | "empty">> => {
  const markdown = await file.text();
  return markdown.trim() === ""
    ? { text: null, title: "", empty: true }
    : {
        text: { name: file.name, markdown },
        title: lessonTitle(file.name, markdown),
        empty: false,
      };
};

type Problem = "text" | "title" | "titleTaken" | "link" | "file";

type Messages = ReturnType<typeof useT>;

interface AddDayProps {
  readonly course: Course;
  readonly shelf: Shelf;
  readonly part: string;
  readonly draft: DayDraft;
  readonly notice: string | null;
  readonly onDraft: (draft: DayDraft) => void;
  readonly onMove: (part: string, said: string) => void;
  readonly onAdded: (part: string, said: string) => void;
}

interface DayRefs {
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly chooseRef: RefObject<HTMLButtonElement | null>;
  readonly pasteRef: RefObject<HTMLTextAreaElement | null>;
  readonly formRef: RefObject<HTMLFormElement | null>;
}

const problemsOf = ({ text, title, video }: DayDraft) => {
  const link = video.link.trim() === "" ? null : videoLinkOf(video.link);
  const found = new Set<Problem>();
  if (text === null) found.add("text");
  else if (title.trim() === "") found.add("title");
  if (video.link.trim() !== "" && link === null) found.add("link");
  if (video.file !== null && courseVideoExtension(video.file.name) === null) found.add("file");
  return { found, link };
};

const lessonPayload = (
  course: Course,
  part: string,
  lesson: { readonly title: string; readonly markdown: string; readonly link: string | null },
): ImportText => ({
  ...BOOK_TEXT_DETAILS,
  kind: "lesson",
  familyName: course.familyName,
  givenName: course.givenName,
  title: lesson.title,
  firstPublished: course.firstPublished,
  edition: null,
  editionYear: null,
  publisher: null,
  translator: null,
  container: course.name,
  part,
  url: course.url,
  markdown: lesson.markdown,
  videoLink: lesson.link,
});

const titleErrorOf = (problems: ReadonlySet<Problem>, t: Messages) => {
  if (problems.has("titleTaken")) return t.course.titleTaken;
  return problems.has("title") ? t.course.needTitle : undefined;
};

const isThen = (event: ReactSubmitEvent) => {
  const native = event.nativeEvent;
  return native instanceof SubmitEvent && native.submitter?.dataset["then"] === "";
};

function useAddDay({ shelf, part, draft, onDraft, onMove }: AddDayProps, t: Messages) {
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [problems, setProblems] = useState<ReadonlySet<Problem>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const clear = (...gone: ReadonlyArray<Problem>) =>
    setProblems((current) => new Set([...current].filter((one) => !gone.includes(one))));

  const took = () => {
    setPasting(false);
    clear("text", "title", "titleTaken");
    setProblem(null);
  };
  const takeText = (found: DayText) => {
    onDraft({
      ...draft,
      text: found,
      title: lessonTitle(found.name ?? "", found.markdown),
      empty: false,
    });
    took();
  };
  const readFile = async (file: File) => {
    if (!isMarkdownName(file.name)) return;
    const read = await textOfFile(file);
    onDraft({ ...draft, ...read });
    if (read.text === null) return;
    took();
    const named = partFromName(file.name);
    if (named === null || named === part) return;
    const free = !shelf.weeks.some((week) =>
      week.slots.some((slot) => slot.part === named && slot.lesson !== null),
    );
    if (free) onMove(named, t.course.otherDay(named));
    else onMove(part, t.course.dayTaken(named));
  };
  return {
    pasting,
    setPasting,
    pasted,
    setPasted,
    problems,
    setProblems,
    busy,
    setBusy,
    problem,
    setProblem,
    clear,
    takeText,
    readFile,
  };
}

type Day = ReturnType<typeof useAddDay>;

function useSubmitDay(props: AddDayProps, day: Day, refs: DayRefs) {
  const t = useT();
  const importText = useAtomSet(importTextAtom, { mode: "promiseExit" });
  const refreshSources = useAtomRefresh(sourcesAtom);
  const { course, part, draft, onAdded } = props;
  const { setProblems, setProblem, setBusy } = day;
  const next = slotAfter(props.shelf, part);

  const upload = (id: string, file: File) => {
    setBusy(t.course.uploading(0));
    return uploadCourseVideo(id, file, (percent) => setBusy(t.course.uploading(percent)));
  };
  const submit = async (then: boolean) => {
    const { text, title, video } = draft;
    const { found, link } = problemsOf(draft);
    setProblems(found);
    if (text === null || found.size > 0) {
      setProblem(null);
      if (text === null) focusAfterRender(refs.chooseRef);
      else focusFirstProblem(refs.formRef.current);
      return;
    }
    setProblem(null);
    setBusy(t.course.adding);
    const payload = lessonPayload(course, part, {
      title: title.trim(),
      markdown: text.markdown,
      link,
    });
    const exit = await importText({ payload });
    if (Exit.isFailure(exit)) {
      setBusy(null);
      const error = Cause.findErrorOption(exit.cause);
      if (Option.isSome(error) && error.value._tag === "SourceNameTaken") {
        setProblems(new Set(["titleTaken"]));
        focusFirstProblem(refs.formRef.current);
      } else {
        setProblem(t.course.addFailed);
      }
      return;
    }
    const copied = video.file === null ? true : await upload(exit.value.id, video.file);
    setBusy(null);
    day.setPasted("");
    const shown = then && next !== null && copied ? next : part;
    onAdded(shown, copied ? t.course.added(part) : t.course.uploadFailed);
    refreshSources();
    if (shown !== part) focusAfterRender(refs.chooseRef);
  };
  return { next, submit };
}

function TextPiece({
  pasteId,
  draft,
  day,
  refs,
  onDraft,
}: {
  readonly pasteId: string;
  readonly draft: DayDraft;
  readonly day: Day;
  readonly refs: DayRefs;
  readonly onDraft: (draft: DayDraft) => void;
}) {
  const { fileRef, chooseRef, pasteRef } = refs;
  const locked = day.busy !== null;
  if (day.pasting) {
    return (
      <PasteText
        pasteId={pasteId}
        pasteRef={pasteRef}
        pasted={day.pasted}
        locked={locked}
        onPasted={day.setPasted}
        onUse={() => day.takeText({ name: null, markdown: day.pasted })}
        onChooseInstead={() => {
          day.setPasting(false);
          focusAfterRender(chooseRef);
        }}
      />
    );
  }
  if (draft.text === null) {
    return (
      <ChooseText
        chooseRef={chooseRef}
        locked={locked}
        invalid={day.problems.has("text")}
        onFile={(file) => void day.readFile(file)}
        onChoose={() => fileRef.current?.click()}
        onPaste={() => {
          day.setPasting(true);
          focusAfterRender(pasteRef);
        }}
      />
    );
  }
  return (
    <ChosenText
      name={draft.text.name}
      markdown={draft.text.markdown}
      locked={locked}
      chooseRef={chooseRef}
      onAnother={() => {
        onDraft({ ...NO_DRAFT, video: draft.video });
        focusAfterRender(chooseRef);
      }}
    />
  );
}

function DayTextBody({
  props,
  day,
  refs,
  pasteId,
}: {
  readonly props: AddDayProps;
  readonly day: Day;
  readonly refs: DayRefs;
  readonly pasteId: string;
}) {
  const t = useT();
  const { draft, notice, onDraft } = props;
  const { fileRef } = refs;
  const locked = day.busy !== null;
  return (
    <div className="panel__body add-day__body">
      <p className="course__hint">{t.course.addHint}</p>
      <p role="status" className="add-day__notice">
        {notice}
      </p>
      <h3 className="add-day__piece">{t.course.text}</h3>
      <input
        ref={fileRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        accept=".md,.markdown,.mdown,.txt,text/markdown"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file !== undefined) void day.readFile(file);
        }}
      />
      <TextPiece pasteId={pasteId} draft={draft} day={day} refs={refs} onDraft={onDraft} />
      {(day.problems.has("text") || draft.empty) && draft.text === null ? (
        <p className="field__error">{t.course.needText}</p>
      ) : null}
      {draft.text === null ? null : (
        <TextField
          label={t.course.title}
          value={draft.title}
          onChange={(value) => {
            onDraft({ ...draft, title: value });
            day.clear("title", "titleTaken");
          }}
          hint={t.course.titleHint}
          error={titleErrorOf(day.problems, t)}
          disabled={locked}
          required
          wide
        />
      )}
    </div>
  );
}

export function AddCourseDay(props: AddDayProps) {
  const { part, draft, onDraft } = props;
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const pasteId = useId();
  const refs: DayRefs = { fileRef, chooseRef, pasteRef, formRef };
  const day = useAddDay(props, t);
  const { next, submit } = useSubmitDay(props, day, refs);
  const locked = day.busy !== null;

  const onSubmit = (event: ReactSubmitEvent) => {
    event.preventDefault();
    void submit(isThen(event));
  };

  return (
    <Panel title={t.course.dayName(part)} initial="accent" meta={t.course.notAdded}>
      <form ref={formRef} className="add-day" onSubmit={onSubmit} noValidate>
        <DayTextBody props={props} day={day} refs={refs} pasteId={pasteId} />
        <div className="panel__body add-day__body">
          <h3 className="add-day__piece">
            {t.course.video} <span className="field__need">{t.course.videoOptional}</span>
          </h3>
          <VideoFields
            draft={draft.video}
            keptFile={null}
            linkError={day.problems.has("link")}
            fileError={day.problems.has("file")}
            disabled={locked}
            onChange={(video) => {
              onDraft({ ...draft, video });
              day.clear("link", "file");
            }}
          />
        </div>
        <FormFoot problem={day.problem} status={day.busy ?? undefined}>
          <button type="submit" className="button button--primary" disabled={locked}>
            {t.course.addDay(part)}
          </button>
          {next === null ? null : (
            <button type="submit" className="button" data-then="" disabled={locked}>
              {t.course.addThen(next)}
            </button>
          )}
        </FormFoot>
      </form>
    </Panel>
  );
}
