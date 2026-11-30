import type { Grade, ScoredCard } from "@glose/contracts";
import { Search } from "lucide-react";
import { type CSSProperties, type ReactNode, useId, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { AiChecksOff, useJudgeShown } from "./CardChecks.tsx";
import { CardItem } from "./CardItem.tsx";
import { Slips } from "./CardSlips.tsx";
import { Flourish } from "./ui.tsx";

type TrayId = "fix" | "ai" | "good";

const PAGE = 50;

const FIRST: Record<TrayId, number> = { fix: PAGE, ai: PAGE, good: PAGE };

const trayOf = (card: ScoredCard): TrayId => {
  if (card.score.grade === "good") return card.ai ? "ai" : "good";
  return "fix";
};

const GRADE_ORDER: Record<Grade, number> = { poor: 0, fix: 1, good: 2 };

const cssVars = (vars: Readonly<Record<`--${string}`, number | string>>): CSSProperties => vars;

interface Sorted {
  readonly matching: ReadonlyArray<ScoredCard>;
  readonly trays: Record<TrayId, ReadonlyArray<ScoredCard>>;
}

const sortCards = (cards: ReadonlyArray<ScoredCard>, needle: string): Sorted => {
  const matching =
    needle === ""
      ? cards
      : cards.filter((card) =>
          [card.question, card.answer, card.from ?? ""].some((text) =>
            text.toLocaleLowerCase().includes(needle),
          ),
        );
  const trays: Record<TrayId, Array<ScoredCard>> = { fix: [], ai: [], good: [] };
  for (const card of matching) trays[trayOf(card)].push(card);
  const fix = trays.fix.toSorted((a, b) => GRADE_ORDER[a.score.grade] - GRADE_ORDER[b.score.grade]);
  return { matching, trays: { fix, ai: trays.ai, good: trays.good } };
};

export function CardTrays({ cards }: { readonly cards: ReadonlyArray<ScoredCard> }) {
  const t = useT();
  const findId = useId();
  const [query, setQuery] = useState("");
  const [limits, setLimits] = useState(FIRST);
  const [goodOpen, setGoodOpen] = useState(false);
  const [openFile, setOpenFile] = useState<string | null>(null);

  const needle = query.trim().toLocaleLowerCase();
  const searching = needle !== "";
  const { matching, trays } = sortCards(cards, needle);
  const goodShown = goodOpen || searching;
  const shown: Record<TrayId, ReadonlyArray<ScoredCard>> = {
    fix: trays.fix.slice(0, limits.fix),
    ai: trays.ai.slice(0, limits.ai),
    good: goodShown ? trays.good.slice(0, limits.good) : [],
  };
  const onScreen = [...shown.fix, ...shown.ai, ...shown.good];
  useJudgeShown(onScreen);

  const open = openFile === null ? undefined : cards.find((card) => card.file === openFile);
  const more = (tray: TrayId) => setLimits({ ...limits, [tray]: limits[tray] + PAGE });

  return (
    <div className="card-desk">
      <FindCards
        findId={findId}
        query={query}
        onQuery={(value) => {
          setQuery(value);
          setLimits(FIRST);
        }}
        matches={searching ? matching.length : null}
        onScreen={onScreen}
      />
      {searching && matching.length === 0 ? (
        <p className="empty">
          {t.recall.nothingFound}{" "}
          <button type="button" className="link-button" onClick={() => setQuery("")}>
            {t.recall.clearSearch}
          </button>
        </p>
      ) : (
        <Trays
          trays={trays}
          shown={shown}
          searching={searching}
          goodOpen={goodOpen}
          onOpen={setOpenFile}
          onMore={more}
          onFoldGood={() => {
            setGoodOpen(false);
            setLimits({ ...limits, good: PAGE });
          }}
          onShowGood={() => setGoodOpen(true)}
        />
      )}
      {open === undefined ? null : <CardSheet card={open} onClose={() => setOpenFile(null)} />}
    </div>
  );
}

function FindCards({
  findId,
  query,
  onQuery,
  matches,
  onScreen,
}: {
  readonly findId: string;
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly matches: number | null;
  readonly onScreen: ReadonlyArray<ScoredCard>;
}) {
  const t = useT();
  return (
    <form role="search" className="card-desk__find" onSubmit={(event) => event.preventDefault()}>
      <label className="sr-only" htmlFor={findId}>
        {t.recall.findLabel}
      </label>
      <span className="register-tools__find">
        <Search className="register-tools__icon" aria-hidden="true" />
        <input
          id={findId}
          className="input"
          type="search"
          value={query}
          placeholder={t.recall.findLabel}
          onChange={(event) => onQuery(event.target.value)}
        />
      </span>
      <p className="status" role="status">
        {matches === null ? null : t.recall.matches(matches)}
      </p>
      <AiChecksOff scores={onScreen.map((card) => card.score)} />
    </form>
  );
}

interface TraysProps {
  readonly trays: Record<TrayId, ReadonlyArray<ScoredCard>>;
  readonly shown: Record<TrayId, ReadonlyArray<ScoredCard>>;
  readonly searching: boolean;
  readonly goodOpen: boolean;
  readonly onOpen: (file: string) => void;
  readonly onMore: (tray: TrayId) => void;
  readonly onFoldGood: () => void;
  readonly onShowGood: () => void;
}

function Trays(props: TraysProps) {
  const { trays, shown, searching, onOpen, onMore } = props;
  const t = useT();
  return (
    <div className="trays">
      <Tray title={t.recall.trays.fix} initial="rubric" total={trays.fix.length}>
        {trays.fix.length === 0 ? (
          <TrayEmpty
            lead={searching ? null : t.recall.fixEmptyTitle}
            body={searching ? t.recall.nothingFound : t.recall.fixEmpty}
          />
        ) : (
          <Slips
            cards={shown.fix}
            total={trays.fix.length}
            onOpen={onOpen}
            onMore={() => onMore("fix")}
          />
        )}
      </Tray>
      <Tray title={t.recall.trays.ai} initial="accent" total={trays.ai.length}>
        {trays.ai.length === 0 ? (
          <TrayEmpty
            lead={searching ? null : t.recall.aiEmptyTitle}
            body={searching ? t.recall.nothingFound : t.recall.aiEmpty}
          />
        ) : (
          <Slips
            cards={shown.ai}
            total={trays.ai.length}
            onOpen={onOpen}
            onMore={() => onMore("ai")}
            rewrite
          />
        )}
      </Tray>
      <GoodTray {...props} />
    </div>
  );
}

function GoodTray({
  trays,
  shown,
  searching,
  goodOpen,
  onOpen,
  onMore,
  onFoldGood,
  onShowGood,
}: TraysProps) {
  const t = useT();
  return (
    <Tray
      title={t.recall.trays.good}
      initial="rubric"
      total={trays.good.length}
      action={
        goodOpen && !searching && trays.good.length > 0 ? (
          <button type="button" className="button button--quiet button--small" onClick={onFoldGood}>
            {t.recall.foldGood}
          </button>
        ) : undefined
      }
    >
      {trays.good.length === 0 ? (
        <TrayEmpty lead={null} body={searching ? t.recall.nothingFound : t.recall.goodEmpty} />
      ) : (
        <GoodSlips
          good={trays.good}
          shown={shown.good}
          open={goodOpen || searching}
          onOpen={onOpen}
          onMore={() => onMore("good")}
          onShowGood={onShowGood}
        />
      )}
    </Tray>
  );
}

function GoodSlips({
  good,
  shown,
  open,
  onOpen,
  onMore,
  onShowGood,
}: {
  readonly good: ReadonlyArray<ScoredCard>;
  readonly shown: ReadonlyArray<ScoredCard>;
  readonly open: boolean;
  readonly onOpen: (file: string) => void;
  readonly onMore: () => void;
  readonly onShowGood: () => void;
}) {
  const t = useT();
  if (open) return <Slips cards={shown} total={good.length} onOpen={onOpen} onMore={onMore} />;
  return (
    <div className="tray__pile">
      <div className="tray__folded">
        <p className="empty empty--lead">{t.recall.goodFolded(good.length)}</p>
        <p className="empty">{t.recall.goodFoldedBody}</p>
        <button type="button" className="button" onClick={onShowGood}>
          {t.recall.showGood}
        </button>
      </div>
      {Array.from({ length: Math.min(2, good.length - 1) }, (_, index) => (
        <span
          key={`edge-${index + 1}`}
          className="review__edge"
          style={cssVars({ "--depth": index + 1 })}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

function Tray({
  title,
  initial,
  total,
  action,
  children,
}: {
  readonly title: string;
  readonly initial: "rubric" | "accent";
  readonly total: number;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  const t = useT();
  const headingId = useId();
  return (
    <section className="tray" data-initial={initial} aria-labelledby={headingId}>
      <div className="tray__head">
        <h2 className="panel__title" id={headingId}>
          {title}
        </h2>
        <span className="tray__count">{t.recall.cardCount(total)}</span>
        {action}
      </div>
      {children}
    </section>
  );
}

function TrayEmpty({ lead, body }: { readonly lead: string | null; readonly body: string }) {
  return (
    <div className="tray__empty">
      {lead === null ? null : <p className="empty empty--lead">{lead}</p>}
      <p className="empty">{body}</p>
    </div>
  );
}

function CardSheet({ card, onClose }: { readonly card: ScoredCard; readonly onClose: () => void }) {
  const t = useT();
  const titleId = useId();
  return (
    <dialog
      className="sheet"
      aria-labelledby={titleId}
      tabIndex={-1}
      ref={(node) => {
        if (node !== null && !node.open) {
          node.showModal();
          node.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="panel" data-initial="rubric">
        <div className="panel__head">
          <h2 className="panel__title" id={titleId}>
            {t.recall.card}
          </h2>
        </div>
        <div className="panel__rule" aria-hidden="true">
          <Flourish />
        </div>
        <div className="panel__body">
          <CardItem
            card={card}
            close={
              <button
                type="button"
                className="button button--quiet sheet__cancel"
                aria-keyshortcuts="Escape"
                onClick={onClose}
              >
                {t.recall.close}
              </button>
            }
          />
        </div>
      </div>
    </dialog>
  );
}
