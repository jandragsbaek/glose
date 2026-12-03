import { isDay, webAddress } from "@glose/contracts";
import { CircleAlert } from "lucide-react";
import { type InputHTMLAttributes, useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { SheetFoot } from "./Backup.tsx";
import { Sheet } from "./ui.tsx";

export interface MarkInput {
  readonly date: string;
  readonly url: string | null;
}

type MarkError = "date" | "url";

type CheckedMark =
  | { readonly ok: true; readonly mark: MarkInput }
  | { readonly ok: false; readonly errors: ReadonlyArray<MarkError> };

const checkMark = (date: string, url: string): CheckedMark => {
  const address = url.trim() === "" ? null : webAddress(url);
  const badAddress = url.trim() !== "" && (address === null || !URL.canParse(address));
  const errors: ReadonlyArray<MarkError> = [
    ...(isDay(date) ? [] : (["date"] as const)),
    ...(badAddress ? (["url"] as const) : []),
  ];
  return errors.length > 0 ? { ok: false, errors } : { ok: true, mark: { date, url: address } };
};

function MarkField({
  id,
  label,
  hint,
  error,
  optional = false,
  autoFocus = false,
  input,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly error: string | null;
  readonly optional?: boolean;
  readonly autoFocus?: boolean;
  readonly input: InputHTMLAttributes<HTMLInputElement>;
}) {
  const t = useT();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
        {optional ? (
          <>
            {" "}
            <span className="field__optional">({t.common.optional})</span>
          </>
        ) : null}
      </label>
      <input
        id={id}
        className="input"
        aria-invalid={error === null ? undefined : true}
        aria-describedby={error === null ? `${id}-hint` : `${id}-hint ${id}-error`}
        data-autofocus={autoFocus ? true : undefined}
        {...input}
      />
      <p className="field__hint" id={`${id}-hint`}>
        {hint}
      </p>
      {error === null ? null : (
        <p className="field__error" id={`${id}-error`}>
          <CircleAlert className="call__icon" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

const useMarkForm = (initialDate: string, onMark: (input: MarkInput) => Promise<boolean>) => {
  const id = useId();
  const [date, setDate] = useState(initialDate);
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<ReadonlyArray<MarkError>>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async (form: HTMLFormElement) => {
    const checked = checkMark(date, url);
    if (!checked.ok) {
      setErrors(checked.errors);
      const first = checked.errors[0];
      if (first !== undefined) form.ownerDocument.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    setSaving(true);
    setFailed(false);
    const done = await onMark(checked.mark);
    setSaving(false);
    if (!done) setFailed(true);
  };
  const change = (field: MarkError, value: string) => {
    if (field === "date") setDate(value);
    else setUrl(value);
    setErrors((now) => now.filter((error) => error !== field));
  };

  return { id, date, url, errors, saving, failed, submit, change };
};

export function MarkPublishedSheet({
  initialDate,
  onMark,
  onClose,
}: {
  readonly initialDate: string;
  readonly onMark: (input: MarkInput) => Promise<boolean>;
  readonly onClose: () => void;
}) {
  const t = useT();
  const form = useMarkForm(initialDate, onMark);
  return (
    <Sheet title={t.writing.markTitle} onClose={onClose}>
      <form
        className="sheet__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.submit(event.currentTarget);
        }}
      >
        <p>{t.writing.markBody}</p>
        <MarkField
          id={`${form.id}-date`}
          label={t.writing.markDate}
          hint={t.writing.markDateHint}
          error={form.errors.includes("date") ? t.writing.markDateError : null}
          autoFocus
          input={{
            type: "date",
            required: true,
            value: form.date,
            onChange: (event) => form.change("date", event.target.value),
          }}
        />
        <MarkField
          id={`${form.id}-url`}
          label={t.writing.markUrl}
          hint={t.writing.markUrlHint}
          optional
          error={form.errors.includes("url") ? t.writing.markUrlError : null}
          input={{
            type: "text",
            inputMode: "url",
            spellCheck: false,
            autoComplete: "off",
            value: form.url,
            onChange: (event) => form.change("url", event.target.value),
          }}
        />
        {form.failed ? (
          <p className="field__error" role="alert">
            <CircleAlert className="call__icon" aria-hidden="true" />
            {t.writing.markFailed}
          </p>
        ) : null}
        <SheetFoot>
          <button type="submit" className="button button--primary" disabled={form.saving}>
            {t.writing.markSave}
          </button>
          <button type="button" className="button button--quiet sheet__cancel" onClick={onClose}>
            {t.writing.cancel}
          </button>
        </SheetFoot>
      </form>
    </Sheet>
  );
}

export function ClearPublishedSheet({
  onClear,
  onClose,
}: {
  readonly onClear: () => Promise<boolean>;
  readonly onClose: () => void;
}) {
  const t = useT();
  const [clearing, setClearing] = useState(false);
  const [failed, setFailed] = useState(false);
  const clear = async () => {
    setClearing(true);
    setFailed(false);
    const done = await onClear();
    setClearing(false);
    if (!done) setFailed(true);
  };
  return (
    <Sheet title={t.writing.clearTitle} onClose={onClose}>
      <p>{t.writing.clearBody}</p>
      {failed ? (
        <p className="field__error" role="alert">
          <CircleAlert className="call__icon" aria-hidden="true" />
          {t.writing.clearFailed}
        </p>
      ) : null}
      <SheetFoot>
        <button type="button" className="button" disabled={clearing} onClick={() => void clear()}>
          {t.writing.clearConfirm}
        </button>
        <button
          type="button"
          className="button button--quiet sheet__cancel"
          data-autofocus
          onClick={onClose}
        >
          {t.writing.keep}
        </button>
      </SheetFoot>
    </Sheet>
  );
}
