import { webLinkCount, type WritingProject } from "@glose/contracts";
import { TriangleAlert } from "lucide-react";

import { ProseEditor } from "./ProseEditor.tsx";
import { dayDate, DeskBar, DeskNote, ElsewhereNote, isMac, saveLabel } from "./WritingDeskBar.tsx";
import { CiteSlip, isDeskCiteKey } from "./WritingCite.tsx";
import { type DeskActions, type DeskState, today, useDesk } from "./WritingDeskState.ts";
import { Checks, Questions, ReviewFlags, ReferenceGlosses } from "./WritingMargins.tsx";
import { followTrail, WritingGraph } from "./WritingGraph.tsx";
import { FocusFoot } from "./WritingLayout.tsx";
import { WritingOverview } from "./WritingOverview.tsx";
import { Proof } from "./WritingProof.tsx";
import { ClearPublishedSheet, MarkPublishedSheet } from "./WritingPublishedSheets.tsx";
import { ReplaceSheet, SiteFolderSheet } from "./WritingSheets.tsx";

interface DeskParts {
  readonly desk: DeskState;
  readonly act: DeskActions;
}

function DeskTop({ desk, act }: DeskParts) {
  const { deskId, fields, update, saveState, pending, mode, chooseMode, graph, editor } = desk;
  return (
    <>
      <DeskBar
        deskId={deskId}
        fields={fields}
        onChange={update}
        saveState={saveState}
        pending={pending}
        mode={mode}
        onMode={chooseMode}
        onCite={() => {
          const at = editor.current?.citePoint() ?? fields.body.length;
          act.openCite(at, at);
        }}
        reviewing={desk.reviewState === "running"}
        onReview={() => void act.runReview()}
        siteFolder={desk.siteFolder}
        website={desk.website}
        sent={desk.sent}
        postFile={desk.postFile}
        publishing={desk.publish.kind === "writing"}
        onPublish={() => void act.runPublish(false)}
        published={desk.published}
        onMarkElsewhere={() => desk.setSheet("mark")}
        pencil={desk.pencil.button}
        graph={
          desk.graphFits
            ? {
                open: desk.besideOpen,
                ready: graph !== null,
                panelId: `${deskId}-graph`,
                onToggle: desk.toggleGraph,
              }
            : null
        }
        onFocus={desk.toggleFocus}
      />
      <DeskNote
        reviewState={desk.reviewState}
        shown={desk.shown}
        onShowQuestions={mode === "write" ? () => desk.setMode("proof") : null}
        publish={desk.publish}
      />
      <ElsewhereNote published={desk.published} onRemoveMark={() => desk.setSheet("clear")} />
    </>
  );
}

function TitleField({ desk, fresh }: { readonly desk: DeskState; readonly fresh: boolean }) {
  const { t, deskId, titleError, saveState } = desk;
  return (
    <>
      <label className="sr-only" htmlFor={`${deskId}-title`}>
        {t.writing.titleLabel}
      </label>
      <input
        id={`${deskId}-title`}
        className="leaf__title-input"
        value={desk.titleInput}
        autoFocus={fresh}
        onFocus={(event) => {
          if (fresh) event.currentTarget.select();
        }}
        aria-invalid={titleError === null ? undefined : true}
        onChange={(event) => {
          desk.setTitleInput(event.target.value);
          desk.overviewMap.current?.refresh();
          if (event.target.value.trim() === "") desk.setSaveState("empty");
          else desk.update({ title: event.target.value.trim() });
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            desk.editor.current?.focus();
          }
        }}
      />
      {titleError !== null || saveState === "empty" ? (
        <p className="field__error leaf__error">
          <TriangleAlert className="call__icon" aria-hidden="true" />
          {titleError ?? t.writing.titleEmpty}
        </p>
      ) : null}
    </>
  );
}

function LeafMeta({ desk }: { readonly desk: DeskState }) {
  const { t, fields } = desk;
  return (
    <p className="leaf__meta">
      <span>
        {t.writing.types[fields.type]} ·{" "}
        {t.writing.meta(desk.words, desk.references.length, webLinkCount(fields.body))}
      </span>
      <span className="leaf__hint">
        {isMac()
          ? t.writing.formatHint({ bold: "⌘B", italic: "⌘I", heading: "⌥⌘2", link: "⇧⌘K" })
          : t.writing.formatHint({
              bold: "Ctrl+B",
              italic: "Ctrl+I",
              heading: "Ctrl+Shift+2",
              link: "Ctrl+Shift+K",
            })}
      </span>
    </p>
  );
}

function DeskEditor({
  desk,
  act,
  editorRef,
  editorBoxRef,
}: DeskParts & {
  readonly editorRef: DeskState["editor"];
  readonly editorBoxRef: DeskState["editorBox"];
}) {
  const { t, fields, references, overviewMap } = desk;
  return (
    <div ref={editorBoxRef}>
      <ProseEditor
        ref={editorRef}
        initial={fields.body}
        flagged={desk.flagged}
        label={t.writing.bodyLabel}
        language={fields.language}
        placeholder={t.writing.placeholder(desk.shortcut)}
        referenceLabel={t.writing.referenceMarkLabel}
        {...desk.tries.editorProps}
        {...desk.pencil.editorProps}
        onChange={(body) => desk.update({ body })}
        onLayout={() => {
          window.requestAnimationFrame(() => desk.latestPlace.current());
          overviewMap.current?.refresh();
        }}
        onCite={(from, to, typed) => act.openCite(from, to, { typed })}
        onEditReference={(start) => {
          const reference = references.find((item) => item.start === start);
          if (reference !== undefined) act.editReference(reference);
        }}
        {...desk.webLink.editorProps}
      />
    </div>
  );
}

function WriteLeaf({ desk, act, fresh }: DeskParts & { readonly fresh: boolean }) {
  const { cite, graph } = desk;
  return (
    <>
      <TitleField desk={desk} fresh={fresh} />
      <LeafMeta desk={desk} />
      <DeskEditor desk={desk} act={act} editorRef={desk.editor} editorBoxRef={desk.editorBox} />
      {desk.tries.slip}
      {cite === null || graph === null ? null : (
        <CiteSlip
          key={cite.opened}
          target={cite}
          nodes={graph.nodes}
          sources={desk.sources ?? []}
          cited={desk.references.map((reference) => reference.target)}
          onCite={act.insertReference}
          onRemove={act.removeReference}
          onClose={act.closeCite}
        />
      )}
      {desk.webLink.slip}
    </>
  );
}

interface MarginParts extends DeskParts {
  readonly marginRef: DeskState["rightMargin"];
}

function RightMargin({ desk, act, marginRef }: MarginParts) {
  const { cite } = desk;
  return (
    <aside className="writing-desk__margin writing-desk__margin--right" ref={marginRef}>
      {desk.mode === "write" ? (
        <ReferenceGlosses
          references={desk.references}
          current={cite?.editing === null ? null : (cite?.from ?? null)}
          onEdit={(reference) => act.editReference(reference)}
          onAddPage={act.addPage}
          onChoose={(reference) => act.editReference(reference)}
        />
      ) : (
        <Questions
          questions={desk.shown?.questions ?? []}
          running={desk.reviewState === "running"}
          onAsk={() => void act.runReview()}
        />
      )}
    </aside>
  );
}

function LeftMargin({ desk, act, marginRef }: MarginParts) {
  const { editor, fields, claims, shown } = desk;
  return (
    <aside className="writing-desk__margin writing-desk__margin--left" ref={marginRef}>
      {desk.mode === "write" ? (
        <ReviewFlags
          claims={claims}
          suggestions={desk.suggestions}
          body={fields.body}
          onChoose={(at) => act.openCite(at, at)}
          onReplace={(from, to, text) => editor.current?.replace(from, to, text)}
        />
      ) : (
        <Checks
          references={desk.references}
          resolved={desk.lookup !== null}
          claims={claims.length}
          reviewed={shown !== null && desk.reviewedBody === fields.body}
          onFix={(reference) => {
            desk.chooseMode("write");
            window.setTimeout(() => {
              editor.current?.select(reference.start, reference.start);
              window.requestAnimationFrame(() =>
                act.editReference(reference, reference.problems.includes("no-location")),
              );
            }, 0);
          }}
          onAsk={() => void act.runReview()}
        />
      )}
    </aside>
  );
}

interface LeavesParts extends DeskParts {
  readonly fresh: boolean;
  readonly deskBoxRef: DeskState["deskBox"];
  readonly leafRef: DeskState["leaf"];
  readonly overviewRef: DeskState["overviewMap"];
}

function DeskLeaves({ desk, act, fresh, deskBoxRef, leafRef, overviewRef }: LeavesParts) {
  const { t, mode, focus, fields, published, editor, editorBox } = desk;
  return (
    <div className="desk-body__desk" ref={deskBoxRef}>
      <div {...desk.deskText} data-mode={mode} data-focus={focus ? "" : undefined}>
        <article ref={leafRef} className="leaf" aria-label={t.writing.deskLabel}>
          {mode === "write" ? (
            <WriteLeaf desk={desk} act={act} fresh={fresh} />
          ) : (
            <Proof
              fields={fields}
              references={desk.references}
              date={dayDate(published?.date ?? today())}
            />
          )}
        </article>

        <RightMargin desk={desk} act={act} marginRef={desk.rightMargin} />
        {desk.overview ? (
          <WritingOverview ref={overviewRef} editor={editor} editorBox={editorBox} leaf={leafRef} />
        ) : null}
        <LeftMargin desk={desk} act={act} marginRef={desk.leftMargin} />
      </div>
    </div>
  );
}

function GraphBeside({ desk }: { readonly desk: DeskState }) {
  const { graph, setTrail, setReading } = desk;
  if (!desk.besideOpen || graph === null) return null;
  return (
    <WritingGraph
      id={`${desk.deskId}-graph`}
      view={graph}
      sources={desk.sources ?? []}
      references={desk.references}
      trail={desk.trail}
      open={desk.reading}
      onOpen={(id) => {
        setTrail((now) => followTrail(now, id));
        setReading(id);
      }}
      onClear={() => {
        setTrail([]);
        setReading(null);
      }}
    />
  );
}

function DeskSheet({ desk, act }: DeskParts) {
  const { sheet, setSheet } = desk;
  if (sheet === null) return null;
  if (sheet === "mark") {
    return (
      <MarkPublishedSheet
        initialDate={today()}
        onMark={act.runMark}
        onClose={() => setSheet(null)}
      />
    );
  }
  if (sheet === "clear") {
    return <ClearPublishedSheet onClear={act.runClear} onClose={() => setSheet(null)} />;
  }
  if (sheet === "site") {
    return (
      <SiteFolderSheet
        initial={desk.siteFolder ?? ""}
        onDone={() => void act.runPublish(false)}
        onClose={() => setSheet(null)}
      />
    );
  }
  return (
    <ReplaceSheet
      file={sheet.replace}
      onReplace={() => void act.runPublish(true)}
      onClose={() => setSheet(null)}
    />
  );
}

export function WritingDesk({
  project,
  fresh,
  onRenamed,
}: {
  readonly project: WritingProject;
  readonly fresh: boolean;
  readonly onRenamed: (id: string) => void;
}) {
  const { desk, act } = useDesk(project, onRenamed);
  const { t, mode, focus, editor, fields } = desk;

  return (
    <div
      className="desk-frame"
      data-graph={desk.besideOpen ? "open" : undefined}
      data-focus={focus ? "" : undefined}
      onKeyDown={(event) => {
        if (mode !== "write" || !isDeskCiteKey(event)) return;
        event.preventDefault();
        const at = editor.current?.citePoint() ?? fields.body.length;
        act.openCite(at, at);
      }}
    >
      <DeskTop desk={desk} act={act} />
      <div className="desk-body">
        <DeskLeaves
          desk={desk}
          act={act}
          fresh={fresh}
          deskBoxRef={desk.deskBox}
          leafRef={desk.leaf}
          overviewRef={desk.overviewMap}
        />
        <GraphBeside desk={desk} />
      </div>

      {focus ? (
        <FocusFoot
          saved={saveLabel(t, desk.saveState, desk.pending)}
          words={desk.words}
          onLeave={desk.toggleFocus}
        />
      ) : null}
      <DeskSheet desk={desk} act={act} />
    </div>
  );
}
