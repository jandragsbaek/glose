import { type ArticleType, parseArticle } from "@glose/contracts";
import { CircleAlert, FileText } from "lucide-react";
import type { ChangeEvent, RefObject } from "react";

import {
  type ArticleField,
  type ArticleValues,
  folded,
  SHOWN_OF,
  TYPES,
} from "../domain/articleForm.ts";
import type { Messages } from "../i18n/en.ts";
import { useT } from "../i18n/I18n.tsx";
import { DropZone, MoreDetails, type TextFile, TextField } from "./textImport.tsx";

export function PasteArticle({
  pasteId,
  pasteRef,
  pasted,
  onPasted,
  onUse,
  onBack,
}: {
  readonly pasteId: string;
  readonly pasteRef: RefObject<HTMLTextAreaElement | null>;
  readonly pasted: string;
  readonly onPasted: (pasted: string) => void;
  readonly onUse: () => void;
  readonly onBack: () => void;
}) {
  const t = useT();
  return (
    <div className="field">
      <label className="field__label" htmlFor={pasteId}>
        {t.importText.pasteLabel}
      </label>
      <textarea
        ref={pasteRef}
        id={pasteId}
        className="textarea add-text__paste"
        value={pasted}
        onChange={(event) => onPasted(event.target.value)}
        spellCheck={false}
      />
      <div className="button-row">
        <button
          type="button"
          className="button button--primary"
          disabled={pasted.trim() === ""}
          onClick={onUse}
        >
          {t.importText.usePasted}
        </button>
        <button type="button" className="button button--quiet" onClick={onBack}>
          {t.importText.backToFile}
        </button>
      </div>
    </div>
  );
}

export function ChooseArticle({
  fileRef,
  chooseRef,
  describedBy,
  kept,
  fromPaste,
  onFiles,
  onPaste,
  onKeep,
}: {
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly chooseRef: RefObject<HTMLButtonElement | null>;
  readonly describedBy: string | undefined;
  readonly kept: TextFile | null;
  readonly fromPaste: boolean;
  readonly onFiles: (files: Promise<ReadonlyArray<File>>) => void;
  readonly onPaste: () => void;
  readonly onKeep: () => void;
}) {
  const t = useT();
  return (
    <DropZone onFiles={onFiles} hint={t.importText.dropHint}>
      <input
        ref={fileRef}
        type="file"
        accept=".md,.markdown,.mdown,.txt,text/markdown,text/plain"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          onFiles(Promise.resolve([...(event.currentTarget.files ?? [])]));
          event.currentTarget.value = "";
        }}
      />
      <button
        ref={chooseRef}
        type="button"
        aria-describedby={describedBy}
        className="button button--primary"
        onClick={() => fileRef.current?.click()}
      >
        <FileText className="button__icon" aria-hidden="true" />
        {t.importText.chooseFile}
      </button>
      <button type="button" className="button button--quiet" onClick={onPaste}>
        {t.importText.paste}
      </button>
      {kept === null ? null : (
        <button type="button" className="button button--quiet" onClick={onKeep}>
          {fromPaste ? t.importText.keepPasted : t.importText.keep(kept.name)}
        </button>
      )}
    </DropZone>
  );
}

export function ChosenArticle({
  name,
  markdown,
  busy,
  anotherRef,
  onAnother,
}: {
  readonly name: string;
  readonly markdown: string;
  readonly busy: boolean;
  readonly anotherRef: RefObject<HTMLButtonElement | null>;
  readonly onAnother: () => void;
}) {
  const t = useT();
  const article = parseArticle(markdown);
  return (
    <div className="add-text__chosen">
      <FileText className="add-text__icon" aria-hidden="true" />
      <div className="add-text__file">
        <p className="add-text__name">{name}</p>
        <p className="add-text__meta">
          {t.importText.chosenMeta(article.units.length, article.words)}
        </p>
      </div>
      <button
        ref={anotherRef}
        type="button"
        className="button button--small"
        disabled={busy}
        onClick={onAnother}
      >
        {t.importText.another}
      </button>
    </div>
  );
}

export function ReadStatus({
  problem,
  reading,
}: {
  readonly problem: { readonly say: (t: Messages) => string } | null;
  readonly reading: boolean;
}) {
  const t = useT();
  if (problem !== null) {
    return (
      <span className="field__error">
        <CircleAlert className="field__error-icon" aria-hidden="true" />
        {problem.say(t)}
      </span>
    );
  }
  return reading ? <span className="form-status">{t.importText.reading}</span> : null;
}

export function ArticleTypeChoice({
  type,
  onType,
}: {
  readonly type: ArticleType;
  readonly onType: (type: ArticleType) => void;
}) {
  const t = useT();
  return (
    <fieldset className="add-text__type">
      <legend className="field__label">{t.importText.type}</legend>
      <div className="segmented">
        {TYPES.map((option) => (
          <label key={option}>
            <input
              type="radio"
              name="article-type"
              value={option}
              checked={type === option}
              onChange={() => onType(option)}
            />
            <span>{t.kinds.articleTypes[option]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface FieldOptions {
  readonly required?: boolean;
  readonly wide?: boolean;
  readonly hint?: string;
}

const labelsOf = (t: Messages, type: ArticleType): Record<ArticleField, string> => ({
  familyName: t.addSource.familyName,
  givenName: t.addSource.givenName,
  otherAuthors: t.importText.otherAuthors,
  title: t.addSource.titleField,
  published: t.importText.published,
  container: t.importText.containers[type],
  volume: t.importText.volume,
  issue: t.importText.issue,
  pages: t.importText.pages,
  doi: t.importText.doi,
  url: t.importText.url,
  accessed: t.importText.accessed,
});

interface ArticleFieldsProps {
  readonly type: ArticleType;
  readonly values: ArticleValues;
  readonly filled: ReadonlyArray<ArticleField>;
  readonly missing: ReadonlyArray<ArticleField>;
  readonly fromPaste: boolean;
  readonly more: boolean;
  readonly onMore: (more: boolean) => void;
  readonly onField: (name: ArticleField) => (value: string) => void;
}

export function ArticleFields(props: ArticleFieldsProps) {
  const { type, values, filled, missing, fromPaste, more, onMore, onField } = props;
  const t = useT();
  const labels = labelsOf(t, type);
  const filledFrom = fromPaste ? t.importText.fromPaste : t.importText.fromFile;
  const errorOf = (name: ArticleField) =>
    name === "published" ? t.importText.needYear : t.importText.needField;
  const field = (name: ArticleField, label: string, options: FieldOptions = {}) => (
    <TextField
      key={name}
      label={label}
      value={values[name]}
      onChange={onField(name)}
      filledFrom={filled.includes(name) ? filledFrom : undefined}
      {...options}
      error={missing.includes(name) ? errorOf(name) : undefined}
      multiline={name === "otherAuthors"}
      {...(name === "url" ? { inputMode: "url" as const } : {})}
    />
  );
  return (
    <>
      <fieldset className="fieldset">
        <legend className="sr-only">{t.addSource.author}</legend>
        {field("familyName", t.addSource.familyName, { required: true })}
        {field("givenName", t.addSource.givenName)}
      </fieldset>
      <fieldset className="fieldset">
        <legend className="sr-only">{t.addSource.work}</legend>
        {field("title", t.addSource.titleField, { required: true, wide: true })}
        {field("published", t.importText.published, {
          required: true,
          hint: t.importText.publishedHint,
        })}
        {field("container", t.importText.containers[type])}
        {SHOWN_OF[type].map((name) => field(name, labels[name], { wide: true }))}
        <MoreDetails summary={t.importText.more[type]} open={more} onToggle={onMore}>
          {field("otherAuthors", t.importText.otherAuthors, {
            wide: true,
            hint: t.importText.otherAuthorsHint,
          })}
          {folded(type).map((name) =>
            field(name, labels[name], {
              ...(name === "url" ? { wide: true } : {}),
              ...(name === "accessed" ? { hint: t.importText.accessedHint } : {}),
            }),
          )}
        </MoreDetails>
      </fieldset>
    </>
  );
}
