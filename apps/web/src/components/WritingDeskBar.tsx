import { POSTS_FOLDER, type WritingProjectFields } from "@glose/contracts";
import { Link } from "@tanstack/react-router";
import { Check, Maximize2, TriangleAlert, Waypoints } from "lucide-react";

import { useT } from "../i18n/I18n.tsx";
import type { Messages } from "../i18n/en.ts";
import { OpenSettingsButton } from "./SettingsWindow.tsx";
import { PieceSettings } from "./WritingPieceSettings.tsx";
import type { ShownReview } from "./WritingMargins.tsx";
import type { SaveState } from "./WritingSave.ts";

export type ReviewState = "idle" | "running" | "done" | "off" | "failed";
export type PublishState =
  | { readonly kind: "idle" }
  | { readonly kind: "writing" }
  | { readonly kind: "written"; readonly file: string }
  | { readonly kind: "failed" };

export const isMac = () =>
  /mac|iphone|ipad/iu.test(navigator.platform === "" ? navigator.userAgent : navigator.platform);

export const saveLabel = (t: Messages, saveState: SaveState, pending: boolean) => {
  if (saveState === "saving") return t.writing.saving;
  if (saveState === "failed" || saveState === "taken") return t.writing.notSaved;
  return pending ? "" : t.writing.saved;
};

interface DeskBarProps {
  readonly deskId: string;
  readonly fields: WritingProjectFields;
  readonly onChange: (change: Partial<WritingProjectFields>) => void;
  readonly saveState: SaveState;
  readonly pending: boolean;
  readonly mode: "write" | "proof";
  readonly onMode: (mode: "write" | "proof") => void;
  readonly onCite: () => void;
  readonly reviewing: boolean;
  readonly onReview: () => void;
  readonly siteFolder: string | null;
  readonly postFile: string;
  readonly publishing: boolean;
  readonly onPublish: () => void;
  readonly pencil: React.ReactNode;
  readonly graph: {
    readonly open: boolean;
    readonly ready: boolean;
    readonly panelId: string;
    readonly onToggle: () => void;
  } | null;
  readonly onFocus: () => void;
}

export function DeskBar(props: DeskBarProps) {
  const { deskId, fields, onChange, saveState, pending, mode, onMode, graph } = props;
  const t = useT();
  return (
    <header className="desk-bar">
      <div className="desk-bar__where">
        <Link to="/writing" className="desk-bar__back">
          {t.writing.title}
        </Link>
        <span className="desk-bar__title">{fields.title}</span>
        <PieceSettings fields={fields} onChange={onChange} />
      </div>
      <div className="desk-bar__tools">
        <span className="desk-bar__status" role="status">
          {saveLabel(t, saveState, pending)}
        </span>
        <fieldset className="segmented desk-bar__mode">
          <legend className="sr-only">{t.writing.mode}</legend>
          {(["write", "proof"] as const).map((option) => (
            <label key={option}>
              <input
                type="radio"
                name={`${deskId}-mode`}
                checked={mode === option}
                onChange={() => onMode(option)}
              />
              <span>{option === "write" ? t.writing.write : t.writing.proof}</span>
            </label>
          ))}
        </fieldset>
        {graph === null ? null : <GraphToggle graph={graph} />}
        <ModeTools {...props} />
      </div>
    </header>
  );
}

function GraphToggle({ graph }: { readonly graph: NonNullable<DeskBarProps["graph"]> }) {
  const t = useT();
  return (
    <button
      type="button"
      className="button desk-bar__graph"
      aria-pressed={graph.open}
      aria-controls={graph.open ? graph.panelId : undefined}
      aria-keyshortcuts={isMac() ? "Meta+G" : "Control+G"}
      title={t.writing.graphToggleTitle}
      disabled={!graph.ready}
      onClick={graph.onToggle}
    >
      <Waypoints className="button__icon" aria-hidden="true" />
      {t.writing.graphToggle}
      <kbd className="key" aria-hidden="true">
        {isMac() ? "⌘G" : "Ctrl+G"}
      </kbd>
    </button>
  );
}

function ModeTools(props: DeskBarProps) {
  const t = useT();
  if (props.mode === "write") return <WriteTools {...props} />;
  if (props.fields.type === "assignment") {
    return <span className="desk-bar__note">{t.writing.pdfLater}</span>;
  }
  return <PublishTools {...props} />;
}

function WriteTools({ onCite, reviewing, onReview, pencil, onFocus }: DeskBarProps) {
  const t = useT();
  const shortcut = isMac() ? "⌘K" : "Ctrl+K";
  return (
    <>
      <button
        type="button"
        className="button desk-bar__focus"
        aria-keyshortcuts={isMac() ? "Meta+Shift+F" : "Control+Shift+F"}
        title={t.writing.focusTitle}
        onClick={onFocus}
      >
        <Maximize2 className="button__icon" aria-hidden="true" />
        {t.writing.focus}
        <kbd className="key" aria-hidden="true">
          {isMac() ? "⇧⌘F" : "Ctrl+Shift+F"}
        </kbd>
      </button>
      {pencil}
      <button
        type="button"
        className="button"
        aria-keyshortcuts={isMac() ? "Meta+K" : "Control+K"}
        onClick={onCite}
      >
        {t.writing.cite}
        <kbd className="key" aria-hidden="true">
          {shortcut}
        </kbd>
      </button>
      <button
        type="button"
        className="button button--quiet"
        disabled={reviewing}
        onClick={onReview}
      >
        {reviewing ? t.writing.reviewing : t.writing.askAi}
      </button>
    </>
  );
}

const publishLabel = (t: Messages, publishing: boolean, siteFolder: string | null) => {
  if (publishing) return t.writing.writingToSite;
  return siteFolder === null ? t.writing.chooseSite : t.writing.writeToSite;
};

function PublishTools({ siteFolder, postFile, publishing, onPublish }: DeskBarProps) {
  const t = useT();
  return (
    <>
      {siteFolder === null ? null : (
        <code
          className="desk-bar__path"
          title={`${siteFolder}/${POSTS_FOLDER.join("/")}/${postFile}`}
        >
          {`${POSTS_FOLDER.join("/")}/${postFile}`}
        </code>
      )}
      <button
        type="button"
        className="button button--primary"
        disabled={publishing}
        onClick={onPublish}
      >
        {publishLabel(t, publishing, siteFolder)}
      </button>
    </>
  );
}

interface DeskNoteProps {
  readonly reviewState: ReviewState;
  readonly shown: ShownReview | null;
  readonly onShowQuestions: (() => void) | null;
  readonly publish: PublishState;
}

function ReviewedNote({
  shown,
  onShowQuestions,
}: {
  readonly shown: ShownReview;
  readonly onShowQuestions: (() => void) | null;
}) {
  const t = useT();
  return (
    <>
      {t.writing.reviewed(shown.claims.length, shown.suggestions.length, shown.questions.length)}
      {shown.questions.length > 0 && onShowQuestions !== null ? (
        <>
          {" "}
          <button type="button" className="link-button" onClick={onShowQuestions}>
            {t.writing.showQuestions(shown.questions.length)}
          </button>
        </>
      ) : null}
    </>
  );
}

function DeskNoteText({ reviewState, shown, onShowQuestions, publish }: DeskNoteProps) {
  const t = useT();
  if (publish.kind === "written") {
    return (
      <>
        <Check className="desk-note__icon desk-note__icon--done" aria-hidden="true" />
        {t.writing.written(publish.file)}
      </>
    );
  }
  if (publish.kind === "failed") {
    return (
      <>
        <TriangleAlert className="desk-note__icon" aria-hidden="true" />
        {t.writing.publishFailed}
      </>
    );
  }
  if (reviewState === "done" && shown !== null) {
    return <ReviewedNote shown={shown} onShowQuestions={onShowQuestions} />;
  }
  if (reviewState === "off") {
    return (
      <>
        <TriangleAlert className="desk-note__icon" aria-hidden="true" />
        {t.writing.reviewOff}{" "}
        <OpenSettingsButton section="chatgpt" className="link-button">
          {t.settings.title}
        </OpenSettingsButton>
      </>
    );
  }
  return (
    <>
      <TriangleAlert className="desk-note__icon" aria-hidden="true" />
      {t.writing.reviewFailed}
    </>
  );
}

export function DeskNote(props: DeskNoteProps) {
  const { reviewState, publish } = props;
  if (
    reviewState !== "off" &&
    reviewState !== "failed" &&
    reviewState !== "done" &&
    publish.kind !== "written" &&
    publish.kind !== "failed"
  ) {
    return null;
  }
  return (
    <p
      className={
        reviewState === "off" || reviewState === "failed" || publish.kind === "failed"
          ? "desk-note desk-note--problem"
          : "desk-note"
      }
      role="status"
    >
      <DeskNoteText {...props} />
    </p>
  );
}
