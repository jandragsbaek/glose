import { type FoundPage, pageAuthorship } from "@glose/contracts";
import { ChevronDown, CircleAlert, TriangleAlert } from "lucide-react";

import { useT } from "../i18n/I18n.tsx";
import { CallNumber } from "./ui.tsx";

export type Problem =
  | { readonly kind: "noTitle" }
  | { readonly kind: "taken"; readonly name: string }
  | { readonly kind: "missing"; readonly numbers: ReadonlyArray<number> }
  | { readonly kind: "page"; readonly reason: "not-kept" | "unreadable" | "quote-gone" }
  | { readonly kind: "failed" };

const problemText = (problem: Problem, t: ReturnType<typeof useT>): string => {
  if (problem.kind === "noTitle") return t.rewrite.noTitle;
  if (problem.kind === "taken") return t.rewrite.nameTaken(problem.name);
  if (problem.kind === "missing") return t.newNote.citesMissing(problem.numbers);
  if (problem.kind === "page") return t.newNote.pageProblems[problem.reason];
  return t.rewrite.saveFailed;
};

export function TitleField({
  id,
  errorId,
  title,
  busy,
  problem,
  onTitle,
  onProblem,
}: {
  readonly id: string;
  readonly errorId: string;
  readonly title: string;
  readonly busy: boolean;
  readonly problem: Problem | null;
  readonly onTitle: (title: string) => void;
  readonly onProblem: (problem: Problem | null) => void;
}) {
  const t = useT();
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {t.newNote.titleLabel}
      </label>
      <textarea
        id={id}
        className="write__title note-leaf__title"
        rows={1}
        value={title}
        placeholder={t.newNote.titlePlaceholder}
        aria-invalid={problem?.kind === "noTitle" || problem?.kind === "taken" || undefined}
        aria-describedby={problem === null ? undefined : errorId}
        readOnly={busy}
        onChange={(event) => {
          onTitle(event.target.value.replaceAll("\n", " "));
          if (problem?.kind === "noTitle" || problem?.kind === "taken") onProblem(null);
        }}
        spellCheck
        autoFocus
      />
    </>
  );
}

export function NoteFoot({
  asking,
  busy,
  becoming,
  problem,
  errorId,
  onDiscard,
  onKeepWriting,
  onCancel,
  cancelRef,
}: {
  readonly asking: boolean;
  readonly busy: boolean;
  readonly becoming: number;
  readonly problem: Problem | null;
  readonly errorId: string;
  readonly onDiscard: () => void;
  readonly onKeepWriting: () => void;
  readonly onCancel: () => void;
  readonly cancelRef: (button: HTMLButtonElement | null) => void;
}) {
  const t = useT();
  return (
    <div className="note-leaf__foot">
      {asking ? (
        <div className="rewrite__discard" role="alertdialog" aria-label={t.rewrite.discardQuestion}>
          <p>{t.rewrite.discardQuestion}</p>
          <button type="button" className="button" disabled={busy} onClick={onDiscard}>
            {t.rewrite.discard}
          </button>
          <button type="button" className="button button--quiet" autoFocus onClick={onKeepWriting}>
            {t.rewrite.keepWriting}
          </button>
        </div>
      ) : (
        <>
          <button type="submit" className="button button--primary" disabled={busy}>
            {busy ? t.newNote.saving : t.newNote.save}
          </button>
          <button
            ref={cancelRef}
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={onCancel}
          >
            {t.rewrite.cancel}
          </button>
          <span className="note-leaf__count" aria-live="polite">
            {t.newNote.becomesSources(becoming)}
          </span>
        </>
      )}
      {problem === null ? null : (
        <p className="field__error note-leaf__error" id={errorId} role="alert">
          <CircleAlert className="call__icon" aria-hidden="true" />
          {problemText(problem, t)}
        </p>
      )}
    </div>
  );
}

export function RestsOn({
  id,
  busy,
  kept,
  source,
  onChoose,
}: {
  readonly id: string;
  readonly busy: boolean;
  readonly kept: ReadonlyArray<FoundPage>;
  readonly source: FoundPage | null;
  readonly onChoose: (id: string | null) => void;
}) {
  const t = useT();
  return (
    <div className="note-leaf__rests">
      {kept.length === 0 ? (
        <span className="note-leaf__rests-label">{t.newNote.restsOn}</span>
      ) : (
        <label className="note-leaf__rests-label" htmlFor={id}>
          {t.newNote.restsOn}
        </label>
      )}
      {source === null ? (
        <span className="note-leaf__none">
          <TriangleAlert className="call__icon" aria-hidden="true" />
          {t.newNote.noSource}
        </span>
      ) : (
        <CallNumber source={pageAuthorship(source)} />
      )}
      {kept.length === 0 ? (
        <span className="note-leaf__hint">{t.newNote.noSourceHint}</span>
      ) : (
        <span className="select note-leaf__select">
          <select
            id={id}
            className="input"
            disabled={busy}
            aria-label={t.newNote.restsOnLabel}
            value={source?.id ?? ""}
            onChange={(event) => onChoose(event.target.value === "" ? null : event.target.value)}
          >
            {kept.map((page) => (
              <option key={page.id} value={page.id}>
                {page.title}
              </option>
            ))}
            <option value="">{t.newNote.noSource}</option>
          </select>
          <ChevronDown className="select__icon" aria-hidden="true" />
        </span>
      )}
    </div>
  );
}
