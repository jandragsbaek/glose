import { useAtomSet } from "@effect/atom-react";
import { type ArticleType, BOOK_TEXT_DETAILS, type ImportText } from "@glose/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { type SubmitEvent, type RefObject, useId, useRef, useState } from "react";

import {
  type ArticleField,
  articleValuesOf,
  type ArticleValues,
  EMPTY_ARTICLE,
  FIELDS_OF,
  fillFromFile,
  folded,
} from "../domain/articleForm.ts";
import { detailsFromMarkdown, isMarkdownName } from "../domain/importText.ts";
import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { importTextAtom, KEYS } from "../state/vault.ts";
import {
  ArticleFields,
  ArticleTypeChoice,
  ChooseArticle,
  ChosenArticle,
  PasteArticle,
  ReadStatus,
} from "./AddArticleText.tsx";
import {
  blank,
  FillLine,
  focusAfterRender,
  focusFirstProblem,
  FormFoot,
  handCursorOn,
  readFiles,
  type TextFile,
  today,
} from "./textImport.tsx";
import { Panel } from "./ui.tsx";

type Say = (t: Messages) => string;

interface Author {
  readonly family?: string;
  readonly given?: string;
}

interface ArticleRefs {
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly chooseRef: RefObject<HTMLButtonElement | null>;
  readonly pasteRef: RefObject<HTMLTextAreaElement | null>;
  readonly anotherRef: RefObject<HTMLButtonElement | null>;
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly wayInRef: RefObject<HTMLDivElement | null>;
}

const yearOf = (published: string) => /\b(\d{4})\b/u.exec(published)?.[1] ?? null;

const lackingOf = (values: ArticleValues, year: string | null): ReadonlyArray<ArticleField> => [
  ...(["familyName", "title"] as const).filter((name) => values[name].trim() === ""),
  ...(year === null ? (["published"] as const) : []),
];

const articlePayload = (
  values: ArticleValues,
  type: ArticleType,
  text: { readonly year: string; readonly markdown: string },
): ImportText => {
  const shown = new Set(FIELDS_OF[type]);
  const kept = (name: ArticleField) => (shown.has(name) ? blank(values[name]) : null);
  return {
    ...BOOK_TEXT_DETAILS,
    kind: "article",
    articleType: type,
    familyName: values.familyName.trim(),
    givenName: blank(values.givenName),
    otherAuthors: values.otherAuthors
      .split(/\n/u)
      .map((name) => name.trim())
      .filter((name) => name !== ""),
    title: values.title.trim(),
    firstPublished: Number(text.year),
    edition: null,
    editionYear: null,
    publisher: null,
    translator: null,
    container: blank(values.container),
    published: blank(values.published),
    volume: kept("volume"),
    issue: kept("issue"),
    pages: kept("pages"),
    doi: kept("doi"),
    url: kept("url"),
    accessed: kept("accessed"),
    markdown: text.markdown,
  };
};

function useArticleType() {
  const [type, setTypeState] = useState<ArticleType>("web");
  const typeRef = useRef(type);
  const kindChangesRef = useRef(0);
  const setType = (next: ArticleType) => {
    typeRef.current = next;
    setTypeState(next);
  };
  const chooseType = (next: ArticleType) => {
    kindChangesRef.current += 1;
    setType(next);
  };
  const typeAfterFill = (hasDoi: boolean, kindChangesAtStart: number): ArticleType =>
    hasDoi && kindChangesRef.current === kindChangesAtStart ? "paper" : typeRef.current;
  return {
    type,
    setType,
    chooseType,
    kindChanges: () => kindChangesRef.current,
    typeAfterFill,
  };
}

function useArticleForm(author: Author) {
  const kind = useArticleType();
  const { type, setType } = kind;
  const [values, setValues] = useState<ArticleValues>(() => ({
    ...EMPTY_ARTICLE,
    familyName: author.family ?? "",
    givenName: author.given ?? "",
    accessed: today(),
  }));
  const [filled, setFilled] = useState<ReadonlyArray<ArticleField>>([]);
  const [submitProblem, setSubmitProblem] = useState<{ readonly say: Say } | null>(null);
  const valuesRef = useRef(values);
  const filledRef = useRef(filled);
  const [missing, setMissing] = useState<ReadonlyArray<ArticleField>>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

  const writeValues = (next: ArticleValues) => {
    valuesRef.current = next;
    setValues(next);
  };
  const writeFilled = (next: ReadonlyArray<ArticleField>) => {
    filledRef.current = next;
    setFilled(next);
  };
  const fillFrom = (markdown: string, kindChangesAtStart: number) => {
    const details = detailsFromMarkdown(markdown);
    const fill = fillFromFile(valuesRef.current, filledRef.current, articleValuesOf(details));
    writeValues(fill.values);
    writeFilled(fill.filled);
    setMissing([]);
    setSubmitProblem(null);
    const nextType = kind.typeAfterFill(details.doi !== null, kindChangesAtStart);
    setType(nextType);
    if (fill.filled.some((key) => key === "otherAuthors" || folded(nextType).includes(key))) {
      setMore(true);
    }
  };
  const set = (name: ArticleField) => (value: string) => {
    writeValues({ ...valuesRef.current, [name]: value });
    writeFilled(filledRef.current.filter((other) => other !== name));
    setMissing((current) => current.filter((other) => other !== name));
  };
  return {
    type,
    values,
    filled,
    submitProblem,
    setSubmitProblem,
    missing,
    setMissing,
    more,
    setMore,
    busy,
    setBusy,
    fillFrom,
    set,
    chooseType: kind.chooseType,
    kindChanges: kind.kindChanges,
  };
}

type ArticleForm = ReturnType<typeof useArticleForm>;

function useArticleWay(form: ArticleForm, refs: ArticleRefs) {
  const [text, setText] = useState<TextFile | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [problem, setProblem] = useState<{ readonly say: Say } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [fromPaste, setFromPaste] = useState(false);

  const take = (found: TextFile, fromPasted = false, kindChangesAtStart = form.kindChanges()) => {
    if (found.markdown.trim() === "") {
      setProblem({ say: (m) => m.importText.empty });
      return;
    }
    setProblem(null);
    setText(found);
    setFromPaste(fromPasted);
    setChoosing(false);
    setPasting(false);
    if (fromPasted) focusAfterRender(refs.anotherRef);
    else handCursorOn(refs.wayInRef.current, refs.anotherRef);
    form.fillFrom(found.markdown, kindChangesAtStart);
  };
  return {
    text,
    pasting,
    setPasting,
    pasted,
    setPasted,
    problem,
    setProblem,
    choosing,
    setChoosing,
    fromPaste,
    take,
  };
}

type ArticleWay = ReturnType<typeof useArticleWay>;

function useArticleReader(form: ArticleForm, way: ArticleWay) {
  const [reading, setReading] = useState(false);
  const readRef = useRef(0);
  const { setProblem } = way;

  const onFiles = async (pending: Promise<ReadonlyArray<File>>) => {
    if (form.busy) return;
    const request = ++readRef.current;
    const kindChangesAtStart = form.kindChanges();
    setProblem(null);
    setReading(true);
    try {
      const [file] = await pending;
      if (request !== readRef.current || file === undefined) return;
      if (!isMarkdownName(file.name)) {
        setProblem({ say: (m) => m.importText.notMarkdown(file.name) });
        return;
      }
      const [found] = await readFiles([file]);
      if (request === readRef.current && found !== undefined) {
        way.take(found, false, kindChangesAtStart);
      }
    } catch {
      if (request === readRef.current) setProblem({ say: (m) => m.importText.readFailed });
    } finally {
      if (request === readRef.current) setReading(false);
    }
  };
  const cancelRead = () => {
    readRef.current += 1;
    setReading(false);
  };
  return { reading, onFiles, cancelRead };
}

type ArticleReader = ReturnType<typeof useArticleReader>;

function useSaveArticle({
  form,
  way,
  refs,
  onSaving,
}: {
  readonly form: ArticleForm;
  readonly way: ArticleWay;
  readonly refs: ArticleRefs;
  readonly onSaving: (saving: boolean) => void;
}) {
  const navigate = useNavigate();
  const importText = useAtomSet(importTextAtom, { mode: "promiseExit" });
  const { setMissing, setSubmitProblem, setBusy } = form;

  return async (event: SubmitEvent) => {
    event.preventDefault();
    const { text, pasting } = way;
    if (text === null) {
      setMissing([]);
      setSubmitProblem(null);
      way.setProblem({ say: (m) => (pasting ? m.importText.needPasted : m.importText.needText) });
      focusAfterRender(pasting ? refs.pasteRef : refs.chooseRef);
      return;
    }
    const year = yearOf(form.values.published);
    const lacking = lackingOf(form.values, year);
    setMissing(lacking);
    if (lacking.length > 0 || year === null) {
      setSubmitProblem({ say: (m) => m.addSource.checkFields });
      focusFirstProblem(refs.formRef.current);
      return;
    }
    setSubmitProblem(null);
    const payload = articlePayload(form.values, form.type, { year, markdown: text.markdown });
    setBusy(true);
    onSaving(true);
    const exit = await importText({ payload, reactivityKeys: [...KEYS.sources, ...KEYS.graph] });
    setBusy(false);
    onSaving(false);
    if (Exit.isSuccess(exit)) {
      await navigate({ to: "/sources/$sourceId", params: { sourceId: exit.value.id }, search: {} });
      return;
    }
    const error = Cause.findErrorOption(exit.cause);
    const taken = Option.isSome(error) && error.value._tag === "SourceNameTaken";
    const fileName = taken ? error.value.fileName : "";
    setSubmitProblem({
      say: (m) =>
        taken ? m.addSource.nameTaken(fileName) : `${m.errors.storage} ${m.errors.storageRecovery}`,
    });
  };
}

interface WayInProps {
  readonly pasteId: string;
  readonly problemId: string;
  readonly refs: ArticleRefs;
  readonly busy: boolean;
  readonly way: ArticleWay;
  readonly reader: ArticleReader;
}

function WayIn(props: WayInProps) {
  const { pasteId, problemId, refs, busy, way, reader } = props;
  const t = useT();
  const { fileRef, chooseRef, pasteRef, anotherRef } = refs;
  const { text } = way;
  if (text !== null && !way.choosing) {
    return (
      <ChosenArticle
        name={way.fromPaste ? t.importText.pasted : text.name}
        markdown={text.markdown}
        busy={busy}
        anotherRef={anotherRef}
        onAnother={() => {
          way.setChoosing(true);
          way.setPasting(false);
          focusAfterRender(chooseRef);
        }}
      />
    );
  }
  if (way.pasting) {
    return (
      <PasteArticle
        pasteId={pasteId}
        pasteRef={pasteRef}
        pasted={way.pasted}
        onPasted={way.setPasted}
        onUse={() => {
          reader.cancelRead();
          way.take({ name: t.importText.pasted, markdown: way.pasted }, true);
        }}
        onBack={() => {
          way.setPasting(false);
          way.setProblem(null);
          focusAfterRender(chooseRef);
        }}
      />
    );
  }
  return (
    <ChooseArticle
      fileRef={fileRef}
      chooseRef={chooseRef}
      describedBy={way.problem === null ? undefined : problemId}
      kept={text}
      fromPaste={way.fromPaste}
      onFiles={(files) => void reader.onFiles(files)}
      onPaste={() => {
        reader.cancelRead();
        way.setPasting(true);
        way.setProblem(null);
        focusAfterRender(pasteRef);
      }}
      onKeep={() => {
        reader.cancelRead();
        way.setChoosing(false);
        way.setPasting(false);
        way.setProblem(null);
        focusAfterRender(anotherRef);
      }}
    />
  );
}

function DetailsForm({
  formRef,
  form,
  fromPaste,
  chosen,
  reading,
  onSubmit,
}: {
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly form: ArticleForm;
  readonly fromPaste: boolean;
  readonly chosen: boolean;
  readonly reading: boolean;
  readonly onSubmit: (event: SubmitEvent) => void;
}) {
  const t = useT();
  return (
    <form ref={formRef} className="add-source__form" onSubmit={onSubmit} noValidate>
      <div className="panel__body add-source__fields">
        <div role="status" className="fill-status">
          {form.filled.length === 0 ? null : (
            <FillLine>
              {fromPaste ? t.importText.filledFromPaste : t.importText.filledFromFile}
            </FillLine>
          )}
        </div>
        <ArticleTypeChoice type={form.type} onType={form.chooseType} />
        <ArticleFields
          type={form.type}
          values={form.values}
          filled={form.filled}
          missing={form.missing}
          fromPaste={fromPaste}
          more={form.more}
          onMore={form.setMore}
          onField={form.set}
        />
      </div>
      <FormFoot problem={form.submitProblem === null ? null : form.submitProblem.say(t)}>
        <button
          type="submit"
          className={chosen ? "button button--primary" : "button"}
          disabled={form.busy || reading}
        >
          {form.busy ? t.importText.adding : t.importText.submit}
        </button>
        <Link to="/sources" className="button button--quiet">
          {t.addSource.cancel}
        </Link>
      </FormFoot>
    </form>
  );
}

export function AddArticle({
  author,
  onSaving,
}: {
  readonly author: Author;
  readonly onSaving: (saving: boolean) => void;
}) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const anotherRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const wayInRef = useRef<HTMLDivElement>(null);
  const pasteId = useId();
  const problemId = useId();
  const refs: ArticleRefs = { fileRef, chooseRef, pasteRef, anotherRef, formRef, wayInRef };
  const form = useArticleForm(author);
  const way = useArticleWay(form, refs);
  const reader = useArticleReader(form, way);
  const submit = useSaveArticle({ form, way, refs, onSaving });

  return (
    <Panel title={t.importText.article} initial="rubric">
      <div ref={wayInRef} className="panel__body">
        <WayIn
          pasteId={pasteId}
          problemId={problemId}
          refs={refs}
          busy={form.busy}
          way={way}
          reader={reader}
        />
        <p role="status" className="add-text__status" id={problemId}>
          <ReadStatus problem={way.problem} reading={reader.reading} />
        </p>
      </div>
      <DetailsForm
        formRef={formRef}
        form={form}
        fromPaste={way.fromPaste}
        chosen={way.text !== null && !way.choosing}
        reading={reader.reading}
        onSubmit={(event) => void submit(event)}
      />
    </Panel>
  );
}
