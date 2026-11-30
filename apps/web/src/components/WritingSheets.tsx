import { useAtomSet } from "@effect/atom-react";
import type { SiteFolderUnavailable } from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { CircleAlert } from "lucide-react";
import { useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { KEYS } from "../state/vault.ts";
import { setSiteFolderAtom } from "../state/writing.ts";
import { SheetFoot } from "./Backup.tsx";
import { Sheet } from "./ui.tsx";

type SiteFolderError = SiteFolderUnavailable["reason"] | "storage";

function SiteFolderField({
  ids,
  folder,
  error,
  onFolder,
}: {
  readonly ids: { readonly inputId: string; readonly hintId: string; readonly errorId: string };
  readonly folder: string;
  readonly error: SiteFolderError | null;
  readonly onFolder: (folder: string) => void;
}) {
  const t = useT();
  const { inputId, hintId, errorId } = ids;
  return (
    <div className="field">
      <label className="field__label" htmlFor={inputId}>
        {t.writing.siteLabel}
      </label>
      <input
        id={inputId}
        className="input"
        spellCheck={false}
        autoComplete="off"
        data-autofocus
        aria-invalid={error === null ? undefined : true}
        aria-describedby={error === null ? hintId : `${hintId} ${errorId}`}
        value={folder}
        onChange={(event) => onFolder(event.target.value)}
      />
      <p className="field__hint" id={hintId}>
        {t.writing.siteHint}
      </p>
      {error === null ? null : (
        <p className="field__error" id={errorId}>
          <CircleAlert className="call__icon" aria-hidden="true" />
          {error === "storage" ? t.errors.storage : t.writing.siteErrors[error]}
        </p>
      )}
    </div>
  );
}

const useSiteFolderSave = (folder: string, onDone: () => void) => {
  const [error, setError] = useState<SiteFolderError | null>(null);
  const [saving, setSaving] = useState(false);
  const setSiteFolder = useAtomSet(setSiteFolderAtom, { mode: "promiseExit" });

  const save = async () => {
    setSaving(true);
    const exit = await setSiteFolder({
      payload: { siteFolder: folder },
      reactivityKeys: KEYS.settings,
    });
    setSaving(false);
    if (Exit.isSuccess(exit)) {
      onDone();
      return;
    }
    const failure = Cause.findErrorOption(exit.cause);
    setError(
      Option.isSome(failure) && failure.value._tag === "SiteFolderUnavailable"
        ? failure.value.reason
        : "storage",
    );
  };

  return { error, setError, saving, save };
};

export function SiteFolderSheet({
  initial,
  onDone,
  onClose,
}: {
  readonly initial: string;
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const t = useT();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const [folder, setFolder] = useState(initial);
  const { error, setError, saving, save } = useSiteFolderSave(folder, onDone);

  return (
    <Sheet title={t.writing.siteTitle} onClose={onClose}>
      <form
        className="sheet__form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <p>{t.writing.siteBody}</p>
        <SiteFolderField
          ids={{ inputId, hintId, errorId }}
          folder={folder}
          error={error}
          onFolder={(next) => {
            setFolder(next);
            setError(null);
          }}
        />
        <SheetFoot>
          <button
            type="submit"
            className="button button--primary"
            disabled={saving || folder.trim() === ""}
          >
            {t.writing.siteSave}
          </button>
          <button type="button" className="button button--quiet sheet__cancel" onClick={onClose}>
            {t.writing.cancel}
          </button>
        </SheetFoot>
      </form>
    </Sheet>
  );
}

export function ReplaceSheet({
  file,
  onReplace,
  onClose,
}: {
  readonly file: string;
  readonly onReplace: () => void;
  readonly onClose: () => void;
}) {
  const t = useT();
  return (
    <Sheet title={t.writing.replaceTitle} onClose={onClose}>
      <p>{t.writing.replaceBody(file)}</p>
      <SheetFoot>
        <button type="button" className="button" onClick={onReplace}>
          {t.writing.replace}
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
