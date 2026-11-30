import { useAtomSet } from "@effect/atom-react";
import type { CatalogRecord, SourceDetails } from "@glose/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { type SubmitEvent, type ReactNode, type RefObject, useRef, useState } from "react";

import {
  EMPTY_FORM,
  type FieldName,
  fillFromCatalog,
  type FormValues,
  formValuesOf,
} from "../domain/sourceForm.ts";
import { useT } from "../i18n/I18n.tsx";
import { createSourceAtom, KEYS } from "../state/vault.ts";
import { FindBook } from "./AddBookFind.tsx";
import {
  FillLine,
  focusAfterRender,
  focusFirstProblem,
  FormFoot,
  MoreDetails,
  TextField,
} from "./textImport.tsx";
import { Panel } from "./ui.tsx";

const YEAR = /^-?\d{1,4}$/u;
const YEAR_FIELDS = ["firstPublished", "editionYear"] as const;
const REQUIRED: ReadonlyArray<FieldName> = ["familyName", "title"];

const text = (values: FormValues, name: FieldName) => {
  const value = values[name].trim();
  return value === "" ? null : value;
};

const year = (values: FormValues, name: FieldName) => {
  const value = text(values, name);
  return value === null ? null : Number(value);
};

interface Fill {
  readonly record: CatalogRecord;
  readonly filled: ReadonlyArray<FieldName>;
  readonly kept: ReadonlyArray<FieldName>;
  readonly replaced: ReadonlyArray<FieldName>;
  readonly before: { readonly values: FormValues; readonly fill: Fill | null };
}

const forget = (fill: Fill | null, name: FieldName): Fill | null =>
  fill === null
    ? null
    : {
        ...fill,
        filled: fill.filled.filter((other) => other !== name),
        replaced: fill.replaced.filter((other) => other !== name),
        before: { ...fill.before, fill: forget(fill.before.fill, name) },
      };

type FieldProblem = "need" | "year";

type Failure = "fields" | "storage" | { readonly nameTaken: string };

type Messages = ReturnType<typeof useT>;

interface Author {
  readonly family?: string;
  readonly given?: string;
}

const FOLDED: ReadonlyArray<FieldName> = ["edition", "translator"];

interface FieldOptions {
  readonly required?: boolean;
  readonly hint?: string;
  readonly wide?: boolean;
}

const fieldErrorOf = (problem: FieldProblem | undefined, t: Messages) => {
  if (problem === undefined) return undefined;
  return problem === "year" ? t.addSource.yearInvalid : t.importText.needField;
};

const failureText = (failure: Failure | null, t: Messages) => {
  if (failure === null) return null;
  if (failure === "fields") return t.addSource.checkFields;
  if (failure === "storage") return `${t.errors.storage} ${t.errors.storageRecovery}`;
  return t.addSource.nameTaken(failure.nameTaken);
};

const fieldProblemsOf = (values: FormValues) => {
  const found: Partial<Record<FieldName, FieldProblem>> = {};
  for (const name of REQUIRED) {
    if (text(values, name) === null) found[name] = "need";
  }
  for (const name of YEAR_FIELDS) {
    const value = text(values, name);
    if (value !== null && !YEAR.test(value)) found[name] = "year";
  }
  return found;
};

const detailsOf = (values: FormValues): SourceDetails => ({
  familyName: text(values, "familyName") ?? "",
  givenName: text(values, "givenName"),
  title: text(values, "title") ?? "",
  firstPublished: year(values, "firstPublished"),
  edition: text(values, "edition"),
  editionYear: year(values, "editionYear"),
  publisher: text(values, "publisher"),
  translator: text(values, "translator"),
});

function useBookForm(author: Author, firstFieldRef: RefObject<HTMLInputElement | null>) {
  const [errors, setErrors] = useState<Partial<Record<FieldName, FieldProblem>>>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState<FormValues>(() => ({
    ...EMPTY_FORM,
    familyName: author.family ?? "",
    givenName: author.given ?? "",
  }));
  const [fill, setFill] = useState<Fill | null>(null);
  const [more, setMore] = useState(false);

  const choose = (record: CatalogRecord) => {
    const filled = fillFromCatalog(values, fill?.filled ?? [], formValuesOf(record.details));
    setFill({
      record,
      filled: filled.filled,
      kept: filled.kept,
      replaced: filled.replaced,
      before: { values, fill },
    });
    setValues(filled.values);
    setErrors({});
    setFailure(null);
    if (FOLDED.some((name) => filled.values[name] !== "")) setMore(true);
    const input = firstFieldRef.current;
    input?.scrollIntoView({ block: "center" });
    input?.focus({ preventScroll: true });
  };
  const undoFill = () => {
    if (fill === null) return;
    const untouched = fill.replaced.map((name) => [name, fill.before.values[name]] as const);
    setValues((current) => ({ ...current, ...Object.fromEntries(untouched) }));
    setFill(fill.before.fill);
    focusAfterRender(firstFieldRef);
  };
  const change = (name: FieldName, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors(({ [name]: _, ...rest }) => rest);
    setFill((current) => forget(current, name));
  };
  return {
    errors,
    setErrors,
    failure,
    setFailure,
    busy,
    setBusy,
    values,
    fill,
    more,
    setMore,
    choose,
    undoFill,
    change,
  };
}

type BookForm = ReturnType<typeof useBookForm>;

function useSaveBook({
  form,
  formRef,
  onSaving,
  onAdded,
}: {
  readonly form: BookForm;
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly onSaving: (saving: boolean) => void;
  readonly onAdded: ((sourceId: string) => void) | undefined;
}) {
  const navigate = useNavigate();
  const createSource = useAtomSet(createSourceAtom, { mode: "promiseExit" });
  const { setErrors, setFailure, setBusy } = form;

  return async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = fieldProblemsOf(form.values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFailure("fields");
      focusFirstProblem(formRef.current);
      return;
    }
    const details = detailsOf(form.values);
    setFailure(null);
    setBusy(true);
    onSaving(true);
    const exit = await createSource({
      payload: details,
      reactivityKeys: [...KEYS.sources, ...KEYS.graph],
    });
    setBusy(false);
    onSaving(false);
    if (Exit.isSuccess(exit)) {
      if (onAdded !== undefined) {
        onAdded(exit.value.id);
        return;
      }
      await navigate({ to: "/sources/$sourceId", params: { sourceId: exit.value.id } });
      return;
    }
    const error = Cause.findErrorOption(exit.cause);
    setFailure(
      Option.isSome(error) && error.value._tag === "SourceNameTaken"
        ? { nameTaken: error.value.fileName }
        : "storage",
    );
  };
}

function FillStatus({ fill, onUndo }: { readonly fill: Fill | null; readonly onUndo: () => void }) {
  const t = useT();
  return (
    <div role="status" className="fill-status">
      {fill === null || (fill.filled.length === 0 && fill.replaced.length === 0) ? null : (
        <FillLine marked={fill.filled.length > 0} onUndo={onUndo}>
          {fill.filled.length > 0 ? t.addSource.filled : t.addSource.emptied}
          {fill.kept.length === 0 ? null : ` ${t.addSource.keptTyped}`}
        </FillLine>
      )}
    </div>
  );
}

function BookFields({
  form,
  firstFieldRef,
}: {
  readonly form: BookForm;
  readonly firstFieldRef: RefObject<HTMLInputElement | null>;
}) {
  const t = useT();
  const { errors, values, fill } = form;
  const field = (name: FieldName, label: string, options: FieldOptions = {}) => (
    <TextField
      name={name}
      label={label}
      required={options.required ?? false}
      hint={options.hint}
      wide={options.wide ?? false}
      inputMode={YEAR_FIELDS.some((other) => other === name) ? "numeric" : undefined}
      error={fieldErrorOf(errors[name], t)}
      value={values[name]}
      filledFrom={fill?.filled.includes(name) === true ? t.addSource.fromCatalog : undefined}
      onChange={(value) => form.change(name, value)}
      inputRef={name === "familyName" ? firstFieldRef : undefined}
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
        {field("firstPublished", t.addSource.firstPublished, {
          hint: t.addSource.firstPublishedHint,
        })}
        {field("editionYear", t.addSource.editionYear, { hint: t.addSource.editionYearHint })}
        {field("publisher", t.addSource.publisher, { wide: true })}
        <MoreDetails summary={t.addSource.more} open={form.more} onToggle={form.setMore}>
          {field("edition", t.addSource.edition, { hint: t.addSource.editionHint })}
          {field("translator", t.addSource.translator)}
        </MoreDetails>
      </fieldset>
    </>
  );
}

export function AddBook({
  author,
  onSaving,
  onAdded,
  title,
  intro,
  submitLabel,
  back,
}: {
  readonly author: Author;
  readonly onSaving: (saving: boolean) => void;
  readonly onAdded?: (sourceId: string) => void;
  readonly title?: string;
  readonly intro?: ReactNode;
  readonly submitLabel?: string;
  readonly back?: ReactNode;
}) {
  const t = useT();
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const form = useBookForm(author, firstFieldRef);
  const submit = useSaveBook({ form, formRef, onSaving, onAdded });
  const { busy, fill } = form;

  return (
    <Panel title={title ?? t.addSource.book} initial="rubric">
      <div className="panel__body">
        {intro}
        <FindBook chosen={fill?.record.id ?? null} onChoose={form.choose} />
      </div>
      <form
        ref={formRef}
        className="add-source__form"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <div className="panel__body add-source__fields">
          <FillStatus fill={fill} onUndo={form.undoFill} />
          <BookFields form={form} firstFieldRef={firstFieldRef} />
        </div>
        <FormFoot problem={failureText(form.failure, t)}>
          {back}
          {back === undefined ? null : <span className="button-row__push" />}
          <button type="submit" className="button button--primary" disabled={busy}>
            {busy ? t.importText.adding : (submitLabel ?? t.addSource.submit)}
          </button>
          {back === undefined ? (
            <Link to="/sources" className="button button--quiet">
              {t.addSource.cancel}
            </Link>
          ) : null}
        </FormFoot>
      </form>
    </Panel>
  );
}
