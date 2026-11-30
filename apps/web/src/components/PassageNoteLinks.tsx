import { linkKey, type Point, type PointLink } from "@glose/contracts";
import { Check, Link2 } from "lucide-react";

import { useT } from "../i18n/I18n.tsx";

type Chosen = {
  readonly added: ReadonlyArray<string>;
  readonly dropped: ReadonlyArray<string>;
  readonly setAdded: (added: ReadonlyArray<string>) => void;
  readonly setDropped: (dropped: ReadonlyArray<string>) => void;
};

export function PassageNoteLinks({
  chosen,
  point,
  finding,
  blocked,
  onAsk,
}: {
  readonly chosen: Chosen;
  readonly point: Point | null;
  readonly finding: boolean;
  readonly blocked: boolean;
  readonly onAsk: () => void;
}) {
  const t = useT();
  const links = (point?.links ?? []).filter(
    (link) => !chosen.dropped.some((name) => linkKey(name) === linkKey(link.note)),
  );
  return (
    <div className="passage-note__links">
      <div className="button-row">
        <button type="button" className="button button--small" disabled={blocked} onClick={onAsk}>
          <Link2 className="button__icon" aria-hidden="true" />
          {t.passages.desk.findLinks}
        </button>
        <span className="field__hint">
          {finding ? t.passages.desk.finding : t.passages.desk.linkHand}
        </span>
      </div>
      {links.length === 0 ? null : (
        <ul className="links">
          {links.map((link) => (
            <li key={link.note}>
              <span className="links__note">
                <span className="wikilink">{link.note}</span>
                <span className="links__why">{link.why}</span>
              </span>
              <span className="links__act">
                <LinkChoice chosen={chosen} link={link} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LinkChoice({ chosen, link }: { readonly chosen: Chosen; readonly link: PointLink }) {
  const t = useT();
  if (chosen.added.some((name) => linkKey(name) === linkKey(link.note))) {
    return (
      <>
        <span className="links__added">
          <Check className="point__icon" aria-hidden="true" />
          {t.extraction.linkAdded}
        </span>
        <button
          type="button"
          className="button button--quiet button--small"
          onClick={() =>
            chosen.setAdded(chosen.added.filter((name) => linkKey(name) !== linkKey(link.note)))
          }
        >
          {t.extraction.undo}
        </button>
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        className="button button--small"
        onClick={() => chosen.setAdded([...chosen.added, link.note])}
      >
        {t.extraction.addLink}
      </button>
      <button
        type="button"
        className="button button--quiet button--small"
        onClick={() => chosen.setDropped([...chosen.dropped, link.note])}
      >
        {t.extraction.dropLink}
      </button>
    </>
  );
}
