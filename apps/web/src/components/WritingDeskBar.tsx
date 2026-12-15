import {
  isPublishedElsewhere,
  opensAsLink,
  POSTS_FOLDER,
  type PublicationRecord,
  type WebsiteOnGitHub,
  type WebsiteUnavailableReason,
  type WritingProjectFields,
} from "@glose/contracts";
import { Link } from "@tanstack/react-router";
import { Check, ExternalLink, Maximize2, TriangleAlert, Waypoints } from "lucide-react";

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
  | { readonly kind: "sent" }
  | { readonly kind: "not-sent"; readonly reason: WebsiteUnavailableReason }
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
  readonly website: WebsiteOnGitHub | null;
  readonly sent: boolean;
  readonly postFile: string;
  readonly publishing: boolean;
  readonly onPublish: () => void;
  readonly published: PublicationRecord | null;
  readonly onMarkElsewhere: () => void;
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

export const dayDate = (day: string) => new Date(`${day}T12:00:00`);

function PublishedElsewhereTools({ published }: { readonly published: PublicationRecord }) {
  const t = useT();
  return (
    <>
      <span className="desk-bar__published">
        <Check className="desk-bar__published-icon" aria-hidden="true" />
        {t.writing.publishedOn(dayDate(published.date))}
      </span>
      {published.url === null || !opensAsLink(published.url) ? null : (
        // oxlint-disable-next-line jandragsbaek/no-explanatory-comments -- opensAsLink accepts only http, https and mailto.
        // nosemgrep: react-href-var
        <a className="button" href={published.url} target="_blank" rel="noreferrer">
          <ExternalLink className="button__icon" aria-hidden="true" />
          {t.writing.openPost}
        </a>
      )}
    </>
  );
}

function websiteLabel(t: Messages, props: DeskBarProps, website: WebsiteOnGitHub) {
  if (props.sent) {
    return (
      <>
        <Check className="button__icon" aria-hidden="true" />
        {t.website.sent}
      </>
    );
  }
  return props.publishing ? t.website.sending : t.website.publishTo(website.name);
}

function WebsiteTools(props: DeskBarProps & { readonly website: WebsiteOnGitHub }) {
  const { website, publishing, sent, onPublish, published, onMarkElsewhere } = props;
  const t = useT();
  return (
    <>
      {published === null ? (
        <button
          type="button"
          className="button button--quiet"
          aria-haspopup="dialog"
          onClick={onMarkElsewhere}
        >
          {t.writing.publishedElsewhere}
        </button>
      ) : (
        <PublishedElsewhereTools published={published} />
      )}
      <button
        type="button"
        className="button button--primary"
        disabled={publishing || sent}
        onClick={onPublish}
      >
        {websiteLabel(t, props, website)}
      </button>
    </>
  );
}

function PublishTools(props: DeskBarProps) {
  const { siteFolder, postFile, publishing, onPublish, published, onMarkElsewhere } = props;
  const t = useT();
  if (isPublishedElsewhere(published)) return <PublishedElsewhereTools published={published} />;
  if (props.website !== null) return <WebsiteTools {...props} website={props.website} />;
  return (
    <>
      {published === null ? (
        <button
          type="button"
          className="button button--quiet"
          aria-haspopup="dialog"
          onClick={onMarkElsewhere}
        >
          {t.writing.publishedElsewhere}
        </button>
      ) : null}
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

const PROBLEM_KINDS: ReadonlySet<PublishState["kind"]> = new Set(["failed", "not-sent"]);

export function ElsewhereNote({
  published,
  onRemoveMark,
}: {
  readonly published: PublicationRecord | null;
  readonly onRemoveMark: () => void;
}) {
  const t = useT();
  if (!isPublishedElsewhere(published)) return null;
  return (
    <p className="desk-note" role="status">
      <Check className="desk-note__icon desk-note__icon--done" aria-hidden="true" />
      {t.writing.publishedElsewhereNote(dayDate(published.date))}{" "}
      <button type="button" className="link-button" aria-haspopup="dialog" onClick={onRemoveMark}>
        {t.writing.removeMark}
      </button>
    </p>
  );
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
  if (publish.kind === "not-sent") {
    return (
      <>
        <TriangleAlert className="desk-note__icon" aria-hidden="true" />
        {t.website.notSent[publish.reason]}
        {publish.reason === "not-chosen" || publish.reason === "not-connected" ? (
          <>
            {" "}
            <OpenSettingsButton section="site" className="link-button">
              {t.website.openSettings}
            </OpenSettingsButton>
          </>
        ) : null}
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
    !PROBLEM_KINDS.has(publish.kind)
  ) {
    return null;
  }
  return (
    <p
      className={
        reviewState === "off" || reviewState === "failed" || PROBLEM_KINDS.has(publish.kind)
          ? "desk-note desk-note--problem"
          : "desk-note"
      }
      role="status"
    >
      <DeskNoteText {...props} />
    </p>
  );
}
