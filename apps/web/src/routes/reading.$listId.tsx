import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import { linkKey, type ReadingList, type Session } from "@glose/contracts";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Check } from "lucide-react";
import { useState } from "react";

import { ListFoundPages } from "../components/ReadingListPages.tsx";
import { FromLink } from "../components/FromLink.tsx";
import {
  Composer,
  Live,
  MessageText,
  NeedsChatGpt,
  SessionProblem,
  useChatGptReady,
} from "../components/Session.tsx";
import { minutesOf, routeOf, type Stop } from "../domain/readingList.ts";
import {
  CallNumber,
  Notice,
  Page,
  Panel,
  SkeletonPanel,
  StorageProblem,
} from "../components/ui.tsx";
import { useLanguage, useT } from "../i18n/I18n.tsx";
import {
  findMorePagesAtom,
  readingListAtom,
  readingListSessionAtom,
} from "../state/readingLists.ts";
import { noSessionAtom, SESSION_KEYS, sessionAtom } from "../state/sessions.ts";
import { graphAtom, sourcesAtom } from "../state/vault.ts";
import { createWritingAtom, WRITING_KEYS } from "../state/writing.ts";

export const Route = createFileRoute("/reading/$listId")({ component: ReadingListPage });

const MAX_TITLES = 50;

function ReadingListPage() {
  const t = useT();
  const { listId } = Route.useParams();
  const result = useAtomValue(readingListAtom(listId));
  const refresh = useAtomRefresh(readingListAtom(listId));
  return AsyncResult.matchWithError(result, {
    onInitial: () => (
      <Page title={t.readingList.newTitle}>
        <SkeletonPanel />
      </Page>
    ),
    onError: (error) =>
      error._tag === "ReadingListNotFound" ? (
        <Page title={t.readingList.newTitle}>
          <Notice tone="warning">
            <p>{t.readingList.notFound}</p>
            <p style={{ marginTop: 10 }}>
              <Link to="/" className="button">
                {t.readingList.back}
              </Link>
            </p>
          </Notice>
        </Page>
      ) : (
        <Page title={t.readingList.newTitle}>
          <StorageProblem onRetry={refresh} />
        </Page>
      ),
    onDefect: () => (
      <Page title={t.readingList.newTitle}>
        <StorageProblem onRetry={refresh} />
      </Page>
    ),
    onSuccess: ({ value }) => <ListView list={value} />,
  });
}

function ListView({ list }: { readonly list: ReadingList }) {
  const t = useT();
  const sources = AsyncResult.getOrElse(useAtomValue(sourcesAtom), () => []);
  const graph = AsyncResult.getOrElse(useAtomValue(graphAtom), () => null);
  const found = AsyncResult.getOrElse(useAtomValue(readingListSessionAtom(list.id)), () => null);
  const live = AsyncResult.getOrElse(
    useAtomValue(found === null ? noSessionAtom : sessionAtom(found.id)),
    () => found,
  );
  const stops = routeOf(list, sources, graph?.nodes ?? []);
  const { total, read } = minutesOf(stops);
  const from =
    list.from === null
      ? undefined
      : graph?.nodes.find((node) => linkKey(node.id) === linkKey(list.from ?? ""));
  return (
    <Page
      title={list.question}
      sub={
        <>
          {t.readingList.sub(stops.length, total, read)}
          {from === undefined ? null : (
            <>
              {" · "}
              {t.readingList.startedFrom} <FromLink node={from} />
            </>
          )}
        </>
      }
      actions={<FindMore list={list} session={live} />}
    >
      <div className="columns reading-list">
        <Panel title={t.readingList.route} initial="accent" meta={t.readingList.routeMeta}>
          <div className="panel__body">
            <RouteStops list={list} stops={stops} />
          </div>
        </Panel>
        <FoundPanel list={list} session={live} />
      </div>
    </Page>
  );
}

function RouteStops({
  list,
  stops,
}: {
  readonly list: ReadingList;
  readonly stops: ReadonlyArray<Stop>;
}) {
  const t = useT();
  return (
    <ol className="route" aria-label={t.readingList.route}>
      {stops.length === 0 ? (
        <li className="route__stop route__stop--empty">
          <span className="route__place" />
          <span className="route__dot" aria-hidden="true" />
          <p className="empty">{t.readingList.emptyRoute}</p>
        </li>
      ) : (
        stops.map((stop) => <RouteStop key={stop.reading.source} stop={stop} />)
      )}
      <WriteStop list={list} />
    </ol>
  );
}

function RouteStop({ stop }: { readonly stop: Stop }) {
  const t = useT();
  const { reading, source, notes, state } = stop;
  const kind =
    source?.articleType === null || source?.articleType === undefined
      ? null
      : t.research.kinds[source.articleType];
  const meta = [kind, source?.container ?? null].filter((part) => part !== null).join(" · ");
  const open = (label: string, primary: boolean) => (
    <Link
      to="/sources/$sourceId"
      params={{ sourceId: reading.source }}
      className={primary ? "button button--primary" : "button button--quiet button--small"}
    >
      {label}
    </Link>
  );
  return (
    <li className="route__stop" data-state={state}>
      <span className="route__place">{t.readingList.places[reading.place]}</span>
      <span className="route__dot" aria-hidden="true" />
      <div className="route__body">
        <p className="route__title">
          {source === undefined ? null : <CallNumber source={source} />}
          <Link to="/sources/$sourceId" params={{ sourceId: reading.source }}>
            {source?.title ?? reading.source}
          </Link>
        </p>
        {meta === "" ? null : <p className="route__meta">{meta}</p>}
        {state === "done" ? (
          <>
            <p className="route__done">
              <Check className="route__check" aria-hidden="true" />
              {t.readingList.readWithNotes(notes.length)}
            </p>
            {notes.length === 0 ? null : (
              <ul className="route__notes">
                {notes.map((note) => (
                  <li key={note.id}>
                    <Link to="/graph" search={{ node: note.id }}>
                      {note.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : state === "here" ? (
          <div className="route__next">
            <p>
              <strong>{t.readingList.nextLabel}</strong>{" "}
              {source?.readingPlace === null || source?.readingPlace === undefined
                ? t.readingList.nextStart
                : t.readingList.next(source.readingPlace)}
            </p>
            {open(
              source?.readingPlace === null || source?.readingPlace === undefined
                ? t.readingList.startReading
                : t.readingList.goOn,
              true,
            )}
          </div>
        ) : (
          <p className="route__later">
            {state === "at" && source?.readingPlace !== null && source?.readingPlace !== undefined
              ? t.readingList.next(source.readingPlace)
              : null}
            {open(state === "at" ? t.readingList.goOn : t.readingList.open, false)}
          </p>
        )}
      </div>
      <span className="route__minutes">{t.readingList.minutes(reading.minutes)}</span>
    </li>
  );
}

function WriteStop({ list }: { readonly list: ReadingList }) {
  const t = useT();
  const language = useLanguage();
  const navigate = useNavigate();
  const create = useAtomSet(createWritingAtom, { mode: "promiseExit" });
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);
  const start = async () => {
    setStarting(true);
    setFailed(false);
    for (let n = 1; n <= MAX_TITLES; n += 1) {
      const exit = await create({
        payload: {
          title: n === 1 ? list.question : `${list.question} ${n}`,
          type: "blog-post",
          language,
          referenceForm: "footnotes",
          citationStyle: "chicago",
          tries: [],
          body: "",
        },
        reactivityKeys: WRITING_KEYS.list,
      });
      if (Exit.isSuccess(exit)) {
        await navigate({ to: "/writing/$projectId", params: { projectId: exit.value.id } });
        return;
      }
      const error = Cause.findErrorOption(exit.cause);
      if (Option.isNone(error) || error.value._tag !== "WritingProjectNameTaken") break;
    }
    setStarting(false);
    setFailed(true);
  };
  return (
    <li className="route__stop route__stop--write">
      <span className="route__place">{t.readingList.writePlace}</span>
      <span className="route__dot" aria-hidden="true" />
      <div className="route__body">
        <p className="route__title">{t.readingList.writeTitle}</p>
        <p className="route__write">{t.readingList.writeBody}</p>
        {failed ? (
          <Notice tone="error">
            <p>{t.readingList.writingFailed}</p>
          </Notice>
        ) : null}
        <p>
          <button type="button" className="button" disabled={starting} onClick={() => void start()}>
            {t.readingList.startWriting}
          </button>
        </p>
      </div>
    </li>
  );
}

function FindMore({
  list,
  session,
}: {
  readonly list: ReadingList;
  readonly session: Session | null;
}) {
  const t = useT();
  const ready = useChatGptReady();
  const find = useAtomSet(findMorePagesAtom);
  if (session === null || !ready) return null;
  return (
    <button
      type="button"
      className="button"
      disabled={session.working}
      onClick={() =>
        find({ payload: { list: list.id, text: "" }, reactivityKeys: SESSION_KEYS.sessions })
      }
    >
      {t.readingList.findMore}
    </button>
  );
}

function FoundPanel({
  list,
  session,
}: {
  readonly list: ReadingList;
  readonly session: Session | null;
}) {
  const t = useT();
  const ready = useChatGptReady();
  const pages = (session?.entries ?? []).flatMap((entry) =>
    entry._tag === "FoundPages" ? entry.pages : [],
  );
  const open = pages.filter((page) => page.state === "open");
  const dropped = pages.filter((page) => page.state === "dropped").length;
  const said = session?.entries.findLast((entry) => entry._tag === "AiMessage");
  return (
    <Panel title={t.readingList.found} initial="rubric" meta={t.readingList.foundMeta(open.length)}>
      <div className="panel__body stack reading-found">
        {session === null || (!ready && session.problem === "not-connected") ? (
          <NeedsChatGpt title={t.readingList.needsChatGpt} body={t.readingList.needsChatGptBody} />
        ) : (
          <>
            {session.working ? (
              <Live session={session} points={[]} onPoint={undefined} />
            ) : said?._tag === "AiMessage" ? (
              <div className="reading-found__said">
                <p className="turn__who">{t.session.ai}</p>
                <MessageText text={said.text} points={[]} onPoint={undefined} />
              </div>
            ) : null}
            <SessionProblem session={session} />
            {session.entries.some((entry) => entry._tag === "WebSearchOff") ? (
              <>
                <Notice tone="info">
                  <p>{t.research.webSearchOff}</p>
                </Notice>
                <Composer session={session} placeholder={t.research.placeholder} />
              </>
            ) : null}
            {open.length === 0 ? (
              session.working ? null : (
                <p className="empty">{t.readingList.noneWaiting}</p>
              )
            ) : (
              <>
                <p className="field__hint">{t.readingList.foundHint}</p>
                <ListFoundPages list={list} pages={open} />
              </>
            )}
          </>
        )}
      </div>
      {pages.length === 0 ? null : (
        <p className="reading-found__foot">
          {[t.readingList.checked, dropped === 0 ? null : t.readingList.dropped(dropped)]
            .filter((part) => part !== null)
            .join(" · ")}
        </p>
      )}
    </Panel>
  );
}
