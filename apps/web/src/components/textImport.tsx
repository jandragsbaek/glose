import { ChevronRight, CircleAlert } from "lucide-react";
import {
  type DragEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type RefObject,
  type TextareaHTMLAttributes,
  useId,
  useState,
} from "react";

import { useT } from "../i18n/I18n.tsx";

export const YEAR = /^-?\d{1,4}$/u;
export const PART = /^\d{1,2}\.\d{1,2}$/u;

export const blank = (value: string) => (value.trim() === "" ? null : value.trim());

export const today = () => {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

export const focusAfterRender = (
  refs: RefObject<HTMLElement | null> | ReadonlyArray<RefObject<HTMLElement | null>>,
  frames = 10,
): void => {
  requestAnimationFrame(() => {
    const target = (Array.isArray(refs) ? refs : [refs])
      .map((ref: RefObject<HTMLElement | null>) => ref.current)
      .find(
        (element) =>
          element?.isConnected === true &&
          !(element instanceof HTMLButtonElement && element.disabled),
      );
    if (target !== undefined && target !== null) target.focus();
    else if (frames > 0) focusAfterRender(refs, frames - 1);
  });
};

export const cursorIsFree = (around: HTMLElement | null) => {
  const active = document.activeElement;
  return active === null || active === document.body || (around?.contains(active) ?? false);
};

export const handCursorOn = (around: HTMLElement | null, to: RefObject<HTMLElement | null>) => {
  const free = cursorIsFree(around);
  requestAnimationFrame(() => {
    if (free || document.activeElement === document.body) focusAfterRender(to);
  });
};

export const focusFirstProblem = (root: HTMLElement | null, skip?: string) =>
  requestAnimationFrame(() => {
    const target = root?.querySelector<HTMLElement>(
      `[aria-invalid="true"]:not(:disabled)${skip === undefined ? "" : `:not(${skip})`}`,
    );
    target?.closest("details")?.setAttribute("open", "");
    target?.focus();
  });

export interface TextFile {
  readonly name: string;
  readonly markdown: string;
}

export const readFiles = async (files: ReadonlyArray<File>): Promise<ReadonlyArray<TextFile>> =>
  Promise.all(files.map(async (file) => ({ name: file.name, markdown: await file.text() })));

const isFileEntry = (entry: FileSystemEntry): entry is FileSystemFileEntry => entry.isFile;

const isDirectoryEntry = (entry: FileSystemEntry): entry is FileSystemDirectoryEntry =>
  entry.isDirectory;

const fileOf = (entry: FileSystemFileEntry) =>
  new Promise<File>((resolve, reject) => {
    entry.file(resolve, reject);
  });

const batchOf = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) => {
    reader.readEntries(resolve, reject);
  });

const inOrder = <A, B>(
  items: ReadonlyArray<A>,
  each: (item: A) => Promise<ReadonlyArray<B>>,
): Promise<ReadonlyArray<B>> =>
  items.reduce<Promise<ReadonlyArray<B>>>(
    async (done, item) => [...(await done), ...(await each(item))],
    Promise.resolve([]),
  );

async function walkReader(reader: FileSystemDirectoryReader): Promise<ReadonlyArray<File>> {
  const batch = await batchOf(reader);
  if (batch.length === 0) return [];
  const files = await inOrder(batch, walkEntry);
  return [...files, ...(await walkReader(reader))];
}

async function walkEntry(entry: FileSystemEntry): Promise<ReadonlyArray<File>> {
  if (isFileEntry(entry)) {
    const file = await fileOf(entry);
    Object.defineProperty(file, "webkitRelativePath", { value: entry.fullPath.slice(1) });
    return [file];
  }
  if (isDirectoryEntry(entry)) return walkReader(entry.createReader());
  return [];
}

export const droppedFiles = async (event: DragEvent): Promise<ReadonlyArray<File>> => {
  const items = [...event.dataTransfer.items];
  const entries = items
    .map((item: Partial<Pick<DataTransferItem, "webkitGetAsEntry">>) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => entry != null);
  if (entries.length === 0) return [...event.dataTransfer.files];
  return inOrder(entries, walkEntry);
};

export function DropZone({
  children,
  onFiles,
  hint,
}: {
  readonly children: ReactNode;
  readonly onFiles: (files: Promise<ReadonlyArray<File>>) => void;
  readonly hint: string;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      className="dropzone"
      data-over={over ? "" : undefined}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        onFiles(droppedFiles(event));
      }}
    >
      <div className="dropzone__actions">{children}</div>
      <p className="dropzone__hint">{hint}</p>
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  name,
  hint,
  required = false,
  wide = false,
  filledFrom,
  error,
  multiline = false,
  inputMode,
  disabled = false,
  inputRef,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly name?: string;
  readonly hint?: string | undefined;
  readonly required?: boolean;
  readonly wide?: boolean;
  readonly filledFrom?: string | undefined;
  readonly error?: string | undefined;
  readonly multiline?: boolean;
  readonly inputMode?: "numeric" | "url" | undefined;
  readonly disabled?: boolean;
  readonly inputRef?: RefObject<HTMLInputElement | null> | undefined;
}) {
  const t = useT();
  const id = useId();
  const describedBy = [
    hint === undefined ? null : `${id}-hint`,
    filledFrom === undefined ? null : `${id}-filled`,
    error === undefined ? null : `${id}-error`,
  ]
    .filter(Boolean)
    .join(" ");
  const props = {
    id,
    name,
    value,
    "aria-describedby": describedBy === "" ? undefined : describedBy,
    "aria-invalid": error === undefined ? undefined : true,
    required,
    disabled,
  } as const;
  return (
    <div className={wide ? "field field--wide" : "field"}>
      <label className="field__label" htmlFor={id}>
        {label}
        {required ? <span className="field__need"> {t.common.required}</span> : null}
      </label>
      <div className="field__control" data-filled={filledFrom === undefined ? undefined : ""}>
        <FieldControl
          props={props}
          multiline={multiline}
          inputMode={inputMode}
          inputRef={inputRef}
          onChange={onChange}
        />
      </div>
      <FieldNotes id={id} notes={{ filledFrom, hint, error }} />
    </div>
  );
}

type ControlProps = Pick<
  InputHTMLAttributes<HTMLInputElement> & TextareaHTMLAttributes<HTMLTextAreaElement>,
  "id" | "name" | "value" | "aria-describedby" | "aria-invalid" | "required" | "disabled"
>;

function FieldControl({
  props,
  multiline,
  inputMode,
  inputRef,
  onChange,
}: {
  readonly props: ControlProps;
  readonly multiline: boolean;
  readonly inputMode: "numeric" | "url" | undefined;
  readonly inputRef: RefObject<HTMLInputElement | null> | undefined;
  readonly onChange: (value: string) => void;
}) {
  if (multiline) {
    return (
      <textarea
        {...props}
        className="input field__lines"
        rows={2}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  return (
    <input
      {...props}
      ref={inputRef}
      className="input"
      inputMode={inputMode}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function FieldNotes({
  id,
  notes: { filledFrom, hint, error },
}: {
  readonly id: string;
  readonly notes: {
    readonly filledFrom: string | undefined;
    readonly hint: string | undefined;
    readonly error: string | undefined;
  };
}) {
  return (
    <>
      {filledFrom === undefined ? null : (
        <span className="sr-only" id={`${id}-filled`}>
          {filledFrom}
        </span>
      )}
      {hint === undefined ? null : (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p className="field__error" id={`${id}-error`}>
          <CircleAlert className="field__error-icon" aria-hidden="true" />
          {error}
        </p>
      )}
    </>
  );
}

export function FillLine({
  children,
  marked = true,
  onUndo,
}: {
  readonly children: ReactNode;
  readonly marked?: boolean;
  readonly onUndo?: (() => void) | undefined;
}) {
  const t = useT();
  return (
    <div className="fill-line">
      {marked ? <span className="fill-line__dot" aria-hidden="true" /> : null}
      <p className="fill-line__text">{children}</p>
      {onUndo === undefined ? null : (
        <button type="button" className="link-button fill-line__undo" onClick={onUndo}>
          {t.addSource.undoFill}
        </button>
      )}
    </div>
  );
}

export function MoreDetails({
  summary,
  open,
  onToggle,
  children,
}: {
  readonly summary: string;
  readonly open: boolean;
  readonly onToggle: (open: boolean) => void;
  readonly children: ReactNode;
}) {
  return (
    <details
      className="more-details field--wide"
      open={open}
      onToggle={(event) => onToggle(event.currentTarget.open)}
    >
      <summary className="more-details__summary">
        <ChevronRight className="more-details__chev" aria-hidden="true" />
        {summary}
      </summary>
      <div className="fieldset more-details__fields">{children}</div>
    </details>
  );
}

export function FormFoot({
  problem,
  status,
  children,
}: {
  readonly problem: string | null;
  readonly status?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="panel__foot">
      {status === undefined ? null : (
        <p role="status" className="form-status">
          {status}
        </p>
      )}
      <p role="alert" className="form-problem">
        {problem === null ? null : (
          <span className="field__error">
            <CircleAlert className="field__error-icon" aria-hidden="true" />
            {problem}
          </span>
        )}
      </p>
      <div className="button-row">{children}</div>
    </div>
  );
}
