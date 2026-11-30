import { useAtomSet } from "@effect/atom-react";
import type { Point, Session } from "@glose/contracts";
import * as Exit from "effect/Exit";
import { Plus } from "lucide-react";
import { type SubmitEvent, useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { addPointAtom, restorePointAtom, sendMessageAtom } from "../state/sessions.ts";
import { PointRow } from "./PointRow.tsx";
import { Notice } from "./ui.tsx";

export function PointsFoot({
  session,
  dropped,
  video,
}: {
  readonly session: Session;
  readonly dropped: ReadonlyArray<Point>;
  readonly video: boolean;
}) {
  const t = useT();
  const inputId = useId();
  const hintId = useId();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [showDropped, setShowDropped] = useState(false);
  const [failed, setFailed] = useState(false);
  const add = useAtomSet(addPointAtom, { mode: "promiseExit" });
  const restore = useAtomSet(restorePointAtom, { mode: "promiseExit" });
  const send = useAtomSet(sendMessageAtom, { mode: "promiseExit" });

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (title.trim() === "") return;
    const exit = await add({ payload: { id: session.id, title } });
    setFailed(Exit.isFailure(exit));
    if (Exit.isSuccess(exit)) {
      setTitle("");
      setAdding(false);
    }
  };

  return (
    <>
      {showDropped && dropped.length > 0 ? (
        <DroppedPoints
          dropped={dropped}
          video={video}
          onRestore={(point) => void restore({ payload: { id: session.id, point: point.id } })}
        />
      ) : null}
      {adding ? (
        <AddPointForm
          ids={{ input: inputId, hint: hintId }}
          title={title}
          failed={failed}
          onTitle={setTitle}
          onSubmit={(event) => void submit(event)}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      <FootButtons
        adding={adding}
        working={session.working}
        dropped={dropped.length}
        showDropped={showDropped}
        onAdd={() => setAdding(true)}
        onProposeMore={() =>
          void send({ payload: { id: session.id, text: t.extraction.proposeMoreRequest } })
        }
        onShowDropped={() => setShowDropped(!showDropped)}
      />
    </>
  );
}

function DroppedPoints({
  dropped,
  video,
  onRestore,
}: {
  readonly dropped: ReadonlyArray<Point>;
  readonly video: boolean;
  readonly onRestore: (point: Point) => void;
}) {
  const t = useT();
  return (
    <div className="points__group">
      <p className="points__head">{t.extraction.dropped}</p>
      <ol className="point-rows point-rows--dropped">
        {dropped.map((point) => (
          <PointRow key={point.id} point={point} video={video} about={false}>
            <button
              type="button"
              className="button button--quiet button--small"
              onClick={() => onRestore(point)}
            >
              {t.extraction.bringBack}
            </button>
          </PointRow>
        ))}
      </ol>
    </div>
  );
}

function AddPointForm({
  ids,
  title,
  failed,
  onTitle,
  onSubmit,
  onCancel,
}: {
  readonly ids: { readonly input: string; readonly hint: string };
  readonly title: string;
  readonly failed: boolean;
  readonly onTitle: (title: string) => void;
  readonly onSubmit: (event: SubmitEvent) => void;
  readonly onCancel: () => void;
}) {
  const t = useT();
  return (
    <form className="points__group points__add" onSubmit={onSubmit}>
      <label className="field__label" htmlFor={ids.input}>
        {t.extraction.addOwnLabel}
      </label>
      <p className="field__hint" id={ids.hint}>
        {t.extraction.addOwnHint}
      </p>
      <input
        id={ids.input}
        className="input"
        aria-describedby={ids.hint}
        value={title}
        onChange={(event) => onTitle(event.target.value)}
        spellCheck
      />
      {failed ? (
        <Notice tone="error">
          <p>{t.extraction.actionFailed}</p>
        </Notice>
      ) : null}
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={title.trim() === ""}>
          {t.extraction.add}
        </button>
        <button type="button" className="button button--quiet" onClick={onCancel}>
          {t.extraction.cancel}
        </button>
      </div>
    </form>
  );
}

function FootButtons({
  adding,
  working,
  dropped,
  showDropped,
  onAdd,
  onProposeMore,
  onShowDropped,
}: {
  readonly adding: boolean;
  readonly working: boolean;
  readonly dropped: number;
  readonly showDropped: boolean;
  readonly onAdd: () => void;
  readonly onProposeMore: () => void;
  readonly onShowDropped: () => void;
}) {
  const t = useT();
  return (
    <div className="points__foot">
      {adding ? null : (
        <button type="button" className="button" onClick={onAdd}>
          <Plus size={16} aria-hidden="true" />
          {t.extraction.addOwn}
        </button>
      )}
      <button type="button" className="button" disabled={working} onClick={onProposeMore}>
        {t.extraction.proposeMore}
      </button>
      {dropped === 0 ? null : (
        <button
          type="button"
          className="button button--quiet points__dropped"
          aria-expanded={showDropped}
          onClick={onShowDropped}
        >
          {showDropped ? t.extraction.hideDropped : t.extraction.showDropped(dropped)}
        </button>
      )}
    </div>
  );
}
