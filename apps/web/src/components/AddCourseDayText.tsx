import { parseArticle } from "@glose/contracts";
import { FileText } from "lucide-react";
import type { RefObject } from "react";

import { isMarkdownName } from "../domain/importText.ts";
import { useT } from "../i18n/I18n.tsx";
import { DropZone } from "./textImport.tsx";

export function PasteText({
  pasteId,
  pasteRef,
  pasted,
  locked,
  onPasted,
  onUse,
  onChooseInstead,
}: {
  readonly pasteId: string;
  readonly pasteRef: RefObject<HTMLTextAreaElement | null>;
  readonly pasted: string;
  readonly locked: boolean;
  readonly onPasted: (pasted: string) => void;
  readonly onUse: () => void;
  readonly onChooseInstead: () => void;
}) {
  const t = useT();
  return (
    <div className="add-day__paste">
      <label className="field__label" htmlFor={pasteId}>
        {t.course.pasteLabel}
      </label>
      <textarea
        ref={pasteRef}
        id={pasteId}
        className="input add-text__paste"
        value={pasted}
        disabled={locked}
        onChange={(event) => onPasted(event.target.value)}
      />
      <div className="button-row">
        <button
          type="button"
          className="button button--primary"
          disabled={pasted.trim() === "" || locked}
          onClick={onUse}
        >
          {t.course.useText}
        </button>
        <button
          type="button"
          className="button button--quiet"
          disabled={locked}
          onClick={onChooseInstead}
        >
          {t.course.chooseInstead}
        </button>
      </div>
    </div>
  );
}

export function ChooseText({
  chooseRef,
  locked,
  invalid,
  onFile,
  onChoose,
  onPaste,
}: {
  readonly chooseRef: RefObject<HTMLButtonElement | null>;
  readonly locked: boolean;
  readonly invalid: boolean;
  readonly onFile: (file: File) => void;
  readonly onChoose: () => void;
  readonly onPaste: () => void;
}) {
  const t = useT();
  return (
    <DropZone
      hint={t.course.dropText}
      onFiles={(files) =>
        void files.then((list) => {
          const file = list.find((one) => isMarkdownName(one.name));
          if (file !== undefined) onFile(file);
        })
      }
    >
      <button
        ref={chooseRef}
        type="button"
        className="button button--primary"
        disabled={locked}
        aria-invalid={invalid ? true : undefined}
        onClick={onChoose}
      >
        <FileText className="button__icon" aria-hidden="true" />
        {t.course.chooseText}
      </button>
      <button type="button" className="button button--quiet" disabled={locked} onClick={onPaste}>
        {t.course.pasteText}
      </button>
    </DropZone>
  );
}

export function ChosenText({
  name,
  markdown,
  locked,
  chooseRef,
  onAnother,
}: {
  readonly name: string | null;
  readonly markdown: string;
  readonly locked: boolean;
  readonly chooseRef: RefObject<HTMLButtonElement | null>;
  readonly onAnother: () => void;
}) {
  const t = useT();
  const article = parseArticle(markdown);
  return (
    <div className="add-text__chosen">
      <FileText className="add-text__icon" aria-hidden="true" />
      <div className="add-text__file">
        <p className="add-text__name">{name ?? t.course.pasteLabel}</p>
        <p className="add-text__meta">{t.course.textCounts(article.units.length, article.words)}</p>
      </div>
      <button
        ref={chooseRef}
        type="button"
        className="button button--small"
        disabled={locked}
        onClick={onAnother}
      >
        {t.course.another}
      </button>
    </div>
  );
}
