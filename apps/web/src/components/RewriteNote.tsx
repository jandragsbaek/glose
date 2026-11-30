import { type GraphNode, type Session, type Source } from "@glose/contracts";
import { CircleAlert } from "lucide-react";
import { type ReactNode } from "react";

import { startEdit } from "../graph/noteEdit.ts";
import { useT } from "../i18n/I18n.tsx";
import { Apparatus, LinkChoices } from "./NewNote.tsx";
import type { WikilinkPart } from "./NoteText.tsx";
import { type RewriteDesk, useRewriteDesk } from "./rewriteDesk.ts";
import { AiCorrectable, SegmentRow, Yours } from "./RewriteRows.tsx";
import { CallNumber, Panel } from "./ui.tsx";

export interface Linking {
  readonly notes: number;
  readonly sources: number;
}

interface RewriteNoteProps {
  readonly node: GraphNode;
  readonly source: Source | undefined;
  readonly linking: Linking;
  readonly renderLink: (part: WikilinkPart) => ReactNode;
  readonly research: Session | null;
  readonly linked: ReadonlySet<string>;
  readonly onChanged: (changed: boolean) => void;
  readonly onClose: () => void;
  readonly onSaving: () => void;
  readonly onSaved: (id: string) => void | Promise<void>;
}

export function RewriteNote(props: RewriteNoteProps) {
  const { node, source, research } = props;
  const t = useT();
  const desk = useRewriteDesk(props);
  const { view } = desk;

  return (
    <Panel
      title={node.kind === "person" ? t.people.wordsLabel(node.title) : t.rewrite[view.deskTitle]}
      initial="accent"
      meta={
        source === undefined ? undefined : (
          <span className="rewrite__source">
            <CallNumber source={source} page={node.page} />
            <span>{source.title}</span>
          </span>
        )
      }
    >
      <form
        className={view.sides ? "rewrite" : "rewrite rewrite--own"}
        onSubmit={(event) => {
          event.preventDefault();
          void desk.submit();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || desk.busy) return;
          event.preventDefault();
          if (desk.asking) desk.keepWriting();
          else desk.cancel();
        }}
      >
        {view.sides ? (
          <div className="rewrite__row rewrite__heads" aria-hidden="true">
            <p className="rewrite__head">{t.rewrite.aiColumn}</p>
            <p className="rewrite__head">{t.rewrite.yourColumn}</p>
          </div>
        ) : null}

        <div className="rewrite__row">
          {view.sides ? <AiTitleCell node={node} desk={desk} /> : null}
          <YourTitleCell node={node} desk={desk} linking={props.linking} source={source} />
        </div>

        <SegmentRows desk={desk} renderLink={props.renderLink} />

        {research === null ? null : (
          <Apparatus quotes={view.quotes} cited={view.cited} busy={desk.busy} onCite={desk.cite} />
        )}
        {view.links.length === 0 ? null : (
          <LinkChoices
            links={view.links}
            checked={desk.checked}
            busy={desk.busy}
            onCheck={desk.check}
          />
        )}

        <RewriteFoot desk={desk} />
      </form>
    </Panel>
  );
}

function AiTitleCell({ node, desk }: { readonly node: GraphNode; readonly desk: RewriteDesk }) {
  const t = useT();
  return (
    <div
      className="rewrite__cell rewrite__cell--ai"
      data-replaced={desk.view.titleRewritten || undefined}
    >
      {node.aiTitle ? (
        <AiCorrectable
          busy={desk.busy}
          scope="title"
          corrected={desk.correctedTitle}
          onCorrect={() => desk.setCorrectedTitle(node.title)}
          onUndo={() => desk.setCorrectedTitle(null)}
          field={
            <textarea
              className="write__title rewrite__title"
              rows={1}
              aria-label={t.aiText.title}
              value={desk.correctedTitle ?? ""}
              readOnly={desk.busy}
              onChange={(event) => desk.setCorrectedTitle(event.target.value.replace(/\n/g, " "))}
              spellCheck
            />
          }
        >
          <h3 className="graph__title">{node.title}</h3>
        </AiCorrectable>
      ) : null}
    </div>
  );
}

function YourTitleCell({
  node,
  desk,
  linking,
  source,
}: {
  readonly node: GraphNode;
  readonly desk: RewriteDesk;
  readonly linking: Linking;
  readonly source: Source | undefined;
}) {
  const t = useT();
  const { ids, problem, view } = desk;
  const titleProblem = problem?.kind === "noTitle" || problem?.kind === "taken";
  return (
    <div className="rewrite__cell">
      <label className={view.sides ? "sr-only" : "field__label"} htmlFor={ids.title}>
        {node.aiTitle ? t.rewrite.titleYours : t.rewrite.titleLabel}
      </label>
      <textarea
        id={ids.title}
        className="write__title rewrite__title"
        rows={1}
        value={desk.title}
        placeholder={node.aiTitle ? t.rewrite.titlePlaceholder : undefined}
        aria-invalid={titleProblem || undefined}
        aria-describedby={titleProblem ? ids.titleError : undefined}
        readOnly={desk.busy}
        onChange={(event) => {
          desk.setTitle(event.target.value.replace(/\n/g, " "));
          desk.setProblem(null);
        }}
        spellCheck
        autoFocus={view.firstAi === -1}
      />
      {problem?.kind === "noTitle" || problem?.kind === "taken" ? (
        <p className="field__error" id={ids.titleError} role="alert">
          <CircleAlert className="call__icon" aria-hidden="true" />
          {problem.kind === "noTitle" ? t.rewrite.noTitle : t.rewrite.nameTaken(problem.name)}
        </p>
      ) : null}
      {view.titleRewritten ? <Yours /> : null}
      {view.finalTitle !== node.title && view.finalTitle !== "" ? (
        <p className="field__hint">
          {t.rewrite.renames(linking.notes, linking.sources, desk.cards)}
        </p>
      ) : null}
      {node.kind === "person" ? null : <PageField desk={desk} source={source} />}
    </div>
  );
}

function PageField({
  desk,
  source,
}: {
  readonly desk: RewriteDesk;
  readonly source: Source | undefined;
}) {
  const t = useT();
  return (
    <label className="write__page rewrite__page" htmlFor={desk.ids.page}>
      {source?.kind === "video" ? t.watch.time : t.rewrite.page}
      <input
        id={desk.ids.page}
        className="input"
        placeholder={source?.kind === "video" ? t.watch.timePlaceholder : undefined}
        value={desk.page}
        readOnly={desk.busy}
        onChange={(event) => desk.setPage(event.target.value)}
      />
    </label>
  );
}

function SegmentRows({
  desk,
  renderLink,
}: {
  readonly desk: RewriteDesk;
  readonly renderLink: (part: WikilinkPart) => ReactNode;
}) {
  const { segments, edits, view, busy } = desk;
  return segments.map((segment, index) => {
    const edit = edits[index] ?? startEdit(segment);
    return (
      <SegmentRow
        key={segment.at}
        segment={segment}
        edit={edit}
        sides={view.sides}
        renderLink={renderLink}
        autoFocus={index === view.firstAi}
        busy={busy}
        tail={index === segments.length - 1 && segment.markdown === "" && index > 0}
        field={(element) => desk.keepField(index, element)}
        onCaret={(at) => desk.keepCaret(index, at)}
        onEdit={(change) => desk.setEdit(index, change)}
      />
    );
  });
}

function RewriteFoot({ desk }: { readonly desk: RewriteDesk }) {
  const t = useT();
  const { problem } = desk;
  return (
    <div className="rewrite__foot">
      {desk.asking ? (
        <DiscardQuestion onDiscard={desk.discard} onKeepWriting={desk.keepWriting} />
      ) : (
        <SaveButtons
          busy={desk.busy}
          view={desk.view}
          cancelButton={desk.focusCancel}
          onCancel={desk.cancel}
        />
      )}
      {problem?.kind === "missing" || problem?.kind === "page" ? (
        <p className="field__error rewrite__failed" role="alert">
          <CircleAlert className="call__icon" aria-hidden="true" />
          {problem.kind === "missing"
            ? t.newNote.citesMissing(problem.numbers)
            : t.newNote.pageProblems[problem.reason]}
        </p>
      ) : null}
      {desk.failed ? (
        <p className="field__error rewrite__failed" role="alert">
          <CircleAlert className="call__icon" aria-hidden="true" />
          {t.rewrite.saveFailed}
        </p>
      ) : null}
    </div>
  );
}

function DiscardQuestion({
  onDiscard,
  onKeepWriting,
}: {
  readonly onDiscard: () => void;
  readonly onKeepWriting: () => void;
}) {
  const t = useT();
  return (
    <div className="rewrite__discard" role="alertdialog" aria-label={t.rewrite.discardQuestion}>
      <p>{t.rewrite.discardQuestion}</p>
      <button type="button" className="button" onClick={onDiscard}>
        {t.rewrite.discard}
      </button>
      <button type="button" className="button button--quiet" autoFocus onClick={onKeepWriting}>
        {t.rewrite.keepWriting}
      </button>
    </div>
  );
}

function SaveButtons({
  busy,
  view,
  cancelButton,
  onCancel,
}: {
  readonly busy: boolean;
  readonly view: RewriteDesk["view"];
  readonly cancelButton: (button: HTMLButtonElement | null) => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  return (
    <>
      <button type="submit" className="button button--primary" disabled={busy}>
        {busy ? t.rewrite.saving : t.rewrite.save}
      </button>
      <button
        ref={cancelButton}
        type="button"
        className="button button--quiet"
        disabled={busy}
        onClick={onCancel}
      >
        {t.rewrite.cancel}
      </button>
      <DeskProgress total={view.total} done={view.done} becoming={view.becoming} />
    </>
  );
}

function DeskProgress({
  total,
  done,
  becoming,
}: {
  readonly total: number;
  readonly done: number;
  readonly becoming: number;
}) {
  const t = useT();
  if (total > 0) {
    return (
      <span className="rewrite__progress" aria-live="polite">
        {t.rewrite.progress(done, total)}
      </span>
    );
  }
  if (becoming > 0) {
    return (
      <span className="rewrite__progress" aria-live="polite">
        {t.notePage.citedBecome(becoming)}
      </span>
    );
  }
  return null;
}
