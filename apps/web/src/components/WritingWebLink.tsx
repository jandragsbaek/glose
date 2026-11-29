import { opensAsLink, webAddress } from "@glose/contracts";
import { type RefObject, useEffect, useId, useRef, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import type { ProseHandle } from "./ProseEditor.tsx";
import type { CloseReason } from "./WritingCite.tsx";
import { isMac } from "./WritingDeskBar.tsx";
import { linkedText, openAddress, type WebLinkTarget } from "./proseWebLinks.ts";

export interface WebLinkSlipTarget extends WebLinkTarget {
  readonly top: number;
  readonly opened: number;
}

export function WebLinkSlip({
  target,
  onSave,
  onRemove,
  onClose,
}: {
  readonly target: WebLinkSlipTarget;
  readonly onSave: (text: string) => void;
  readonly onRemove: () => void;
  readonly onClose: (reason: CloseReason) => void;
}) {
  const t = useT();
  const addressId = useId();
  const wordsId = useId();
  const hintId = useId();
  const slip = useRef<HTMLDivElement | null>(null);
  const editing = target.link;
  const askWords = editing === null && target.words === "";
  const [typed, setTyped] = useState(editing?.address ?? "");
  const [words, setWords] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const address = webAddress(typed);

  const close = useRef(onClose);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a ref, not state: the outside-click listener, made once, calls the newest close.
  useEffect(() => {
    close.current = onClose;
  });
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- DOM, not state: a click outside the slip closes it, as a popover does.
  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (event.target instanceof Node && slip.current?.contains(event.target)) return;
      close.current("outside");
    };
    const listen = window.setTimeout(() => document.addEventListener("mousedown", outside), 0);
    slip.current?.scrollIntoView({ block: "nearest" });
    return () => {
      window.clearTimeout(listen);
      document.removeEventListener("mousedown", outside);
    };
  }, []);

  const save = () => {
    const shown = askWords ? words.trim() : target.words;
    if (address === null) {
      setProblem(t.webLink.invalid);
      return;
    }
    if (shown === "" || /[[\]\n]/u.test(shown)) {
      setProblem(t.webLink.noWords);
      return;
    }
    onSave(linkedText(target, address, shown));
  };

  return (
    <div
      ref={slip}
      className="web-link-slip"
      role="dialog"
      aria-label={askWords ? t.webLink.slipNew : t.webLink.slipLabel(target.words)}
      style={{ top: target.top }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose("escape");
        }
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="web-link-slip__head">
          <span className="web-link-slip__what">{t.webLink.short}</span>
          {askWords ? null : <span className="web-link-slip__words">{target.words}</span>}
        </div>
        <div className="web-link-slip__fields">
          {askWords ? (
            <>
              <label className="web-link-slip__label" htmlFor={wordsId}>
                {t.webLink.words}
              </label>
              <input
                id={wordsId}
                className="input web-link-slip__input"
                type="text"
                autoComplete="off"
                autoFocus
                placeholder={t.webLink.wordsHint}
                value={words}
                onChange={(event) => {
                  setWords(event.target.value);
                  setProblem(null);
                }}
              />
            </>
          ) : null}
          <label className="web-link-slip__label" htmlFor={addressId}>
            {t.webLink.address}
          </label>
          <input
            id={addressId}
            className="input web-link-slip__input"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            autoFocus={!askWords}
            aria-describedby={hintId}
            aria-invalid={problem === t.webLink.invalid ? true : undefined}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setProblem(null);
            }}
          />
          <p
            className={
              problem === null ? "web-link-slip__hint" : "web-link-slip__hint field__error"
            }
            id={hintId}
            role={problem === null ? undefined : "alert"}
          >
            {problem ?? t.webLink.addressHint}
          </p>
        </div>
        <div className="web-link-slip__foot">
          {editing !== null && opensAsLink(editing.address) ? (
            <button
              type="button"
              className="button button--quiet"
              onClick={() => openAddress(editing.address)}
            >
              {t.webLink.open}
            </button>
          ) : null}
          {editing === null ? null : (
            <button type="button" className="button button--quiet" onClick={onRemove}>
              {t.webLink.remove}
            </button>
          )}
          <span className="web-link-slip__room" />
          <button type="submit" className="button button--primary">
            {editing === null ? t.webLink.add : t.webLink.save}
            <kbd className="key" aria-hidden="true">
              {isMac() ? "↵" : "Enter"}
            </kbd>
          </button>
        </div>
      </form>
    </div>
  );
}

export function useDeskWebLink(
  editor: RefObject<ProseHandle | null>,
  editorBox: RefObject<HTMLDivElement | null>,
  onOpen: () => void,
) {
  const t = useT();
  const [target, setTarget] = useState<WebLinkSlipTarget | null>(null);
  const replace = (text: string) => {
    if (target === null) return;
    setTarget(null);
    editor.current?.replace(target.from, target.to, text);
  };
  const slip =
    target === null ? null : (
      <WebLinkSlip
        key={target.opened}
        target={target}
        onSave={replace}
        onRemove={() => replace(target.words)}
        onClose={(reason) => {
          setTarget(null);
          if (reason === "escape") window.requestAnimationFrame(() => editor.current?.focus());
        }}
      />
    );
  return {
    slip,
    editorProps: {
      webLinkHint: t.webLink.tipHint(isMac()),
      onWebLink: (next: WebLinkTarget) => {
        onOpen();
        const line = editor.current?.bottomOf(next.to) ?? 0;
        const box = editorBox.current?.offsetTop ?? 0;
        setTarget({ ...next, top: box + line + 8, opened: Date.now() });
      },
    },
    close: () => setTarget(null),
  };
}
