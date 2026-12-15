import {
  GloseRpcGroup,
  PageRefused,
  publicSession,
  RPC_METHODS,
  type WebsiteCreation,
} from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as Stream from "effect/Stream";

import * as CardChecks from "./cards/CardChecks.ts";
import * as Cards from "./cards/Cards.ts";
import * as Catalog from "./catalog/Catalog.ts";
import * as Videos from "./catalog/Videos.ts";
import * as ChatGpt from "./chatgpt/ChatGpt.ts";
import * as DebugReports from "./debug/DebugReports.ts";
import * as GitHub from "./github/GitHub.ts";
import * as Graph from "./vault/Graph.ts";
import * as Notes from "./vault/Notes.ts";
import * as Passages from "./vault/Passages.ts";
import * as Courses from "./vault/Courses.ts";
import * as ReadingLists from "./vault/ReadingLists.ts";
import * as Sources from "./vault/Sources.ts";
import * as ServerInfo from "./info/ServerInfo.ts";
import * as Recall from "./recall/Recall.ts";
import * as Sessions from "./sessions/Sessions.ts";
import * as SourceReset from "./sessions/SourceReset.ts";
import * as Settings from "./settings/Settings.ts";
import * as Setup from "./settings/Setup.ts";
import * as Vaults from "./settings/Vaults.ts";
import * as Versions from "./versions/Versions.ts";
import * as Website from "./website/Website.ts";
import * as Writing from "./writing/Writing.ts";

type Handlers = Partial<RpcGroup.HandlersFrom<RpcGroup.Rpcs<typeof GloseRpcGroup>>>;

interface RpcServices {
  readonly info: ServerInfo.ServerInfo["Service"];
  readonly settings: Settings.Settings["Service"];
  readonly debugReports: DebugReports.DebugReports["Service"];
  readonly setup: Setup.Setup["Service"];
  readonly vaults: Vaults.Vaults["Service"];
  readonly sources: Sources.Sources["Service"];
  readonly graph: Graph.Graph["Service"];
  readonly notes: Notes.Notes["Service"];
  readonly passages: Passages.Passages["Service"];
  readonly catalog: Catalog.Catalog["Service"];
  readonly videos: Videos.Videos["Service"];
  readonly chatGpt: ChatGpt.ChatGpt["Service"];
  readonly sessions: Sessions.Sessions["Service"];
  readonly reset: SourceReset.SourceReset["Service"];
  readonly cards: Cards.Cards["Service"];
  readonly checks: CardChecks.CardChecks["Service"];
  readonly recall: Recall.Recall["Service"];
  readonly versions: Versions.Versions["Service"];
  readonly github: GitHub.GitHub["Service"];
  readonly writing: Writing.Writing["Service"];
  readonly website: Website.Website["Service"];
  readonly readingLists: ReadingLists.ReadingLists["Service"];
  readonly courses: Courses.Courses["Service"];
}

const settingsHandlers = ({ info, settings, setup, vaults, debugReports }: RpcServices) =>
  ({
    [RPC_METHODS.serverInfo]: () => info.get,
    [RPC_METHODS.settingsGet]: () => settings.get,
    [RPC_METHODS.settingsSetLanguage]: ({ language }) => settings.setLanguage(language),
    [RPC_METHODS.setupComplete]: (input) => vaults.open(input),
    [RPC_METHODS.vaultsList]: () => vaults.list,
    [RPC_METHODS.vaultsForget]: ({ folder }) => vaults.forget(folder),
    [RPC_METHODS.vaultsWatch]: () => vaults.watchOpenFolder,
    [RPC_METHODS.setupCheckRemote]: ({ url }) => setup.checkRemote(url),
    [RPC_METHODS.settingsSetSiteFolder]: ({ siteFolder }) => settings.setSiteFolder(siteFolder),
    [RPC_METHODS.settingsSetDebugMode]: ({ on }) => debugReports.setDebugMode(on),
    [RPC_METHODS.debugSaveReport]: (report) =>
      info.get.pipe(Effect.flatMap(({ version }) => debugReports.save(report, version))),
  }) satisfies Handlers;

const sourceHandlers = ({ sources, videos, reset }: RpcServices) =>
  ({
    [RPC_METHODS.sourcesList]: () => sources.list,
    [RPC_METHODS.sourcesGet]: ({ id }) => sources.get(id),
    [RPC_METHODS.sourcesCreate]: (details) => sources.create(details),
    [RPC_METHODS.sourcesSaveFreeText]: (input) => sources.saveFreeText(input),
    [RPC_METHODS.sourcesChooseStart]: (input) => sources.chooseStart(input),
    [RPC_METHODS.sourcesAdvance]: (input) => sources.advance(input),
    [RPC_METHODS.sourcesImportText]: (input) => sources.importText(input),
    [RPC_METHODS.sourcesSetPlace]: (input) => sources.setPlace(input),
    [RPC_METHODS.sourcesAddVideo]: (input) => sources.addVideo(input),
    [RPC_METHODS.sourcesSetLessonVideo]: (input) => sources.setLessonVideo(input),
    [RPC_METHODS.sourcesLookupVideo]: ({ url }) => videos.lookup(url),
    [RPC_METHODS.sourcesFootprint]: ({ id }) => reset.footprint(id),
    [RPC_METHODS.sourcesStartOver]: (input) => reset.startOver(input),
    [RPC_METHODS.sourcesDelete]: ({ id }) => reset.remove(id),
    [RPC_METHODS.articlesGet]: ({ id }) =>
      sources.articleText(id).pipe(Effect.map((markdown) => ({ markdown }))),
    [RPC_METHODS.articlesMarkPassage]: (input) => sources.markPassage(input),
    [RPC_METHODS.articlesRemovePassage]: (input) => sources.removePassage(input),
    [RPC_METHODS.articlesSetPassageWords]: (input) => sources.setPassageWords(input),
  }) satisfies Handlers;

const noteHandlers = ({ graph, notes, sessions }: RpcServices) =>
  ({
    [RPC_METHODS.graphRead]: () => graph.read,
    [RPC_METHODS.notesSave]: (input) => notes.save(input),
    [RPC_METHODS.notesGrow]: ({ id, growth }) => notes.grow(id, growth),
    [RPC_METHODS.notesTend]: ({ id }) => notes.tend(id),
    [RPC_METHODS.peopleCreate]: (person) => notes.createPerson(person),
    [RPC_METHODS.graphSetProperty]: (input) => notes.setProperty(input),
    [RPC_METHODS.notesCreate]: (input) => sessions.createNote(input),
    [RPC_METHODS.notesExtend]: (input) => sessions.extendNote(input),
  }) satisfies Handlers;

const readingHandlers = ({ sessions, courses, readingLists, catalog }: RpcServices) =>
  ({
    [RPC_METHODS.researchStart]: (input) =>
      sessions.startResearch(input).pipe(Effect.map(publicSession)),
    [RPC_METHODS.researchKeepPage]: (input) => sessions.keepPage(input),
    [RPC_METHODS.researchDropPage]: (input) => sessions.dropPage(input),
    [RPC_METHODS.coursesList]: () => courses.list,
    [RPC_METHODS.coursesSave]: (input) => courses.save(input),
    [RPC_METHODS.readingListsList]: () => readingLists.list,
    [RPC_METHODS.readingListsGet]: ({ id }) => readingLists.get(id),
    [RPC_METHODS.readingListsCreate]: (input) =>
      Effect.tap(readingLists.create(input), (list) => sessions.startReadingList(list)),
    [RPC_METHODS.readingListsKeepPage]: (input) =>
      sessions.keepReadingPage(input).pipe(
        Effect.catchTags({
          SourceNotFound: () =>
            Effect.fail(new PageRefused({ page: input.page, reason: "unreadable" })),
        }),
      ),
    [RPC_METHODS.readingListsDropPage]: (input) => sessions.dropReadingPage(input),
    [RPC_METHODS.readingListsFindMore]: (input) => sessions.findMorePages(input),
    [RPC_METHODS.catalogSearch]: ({ query }) => catalog.search(query),
  }) satisfies Handlers;

const accountHandlers = ({ chatGpt, github, website }: RpcServices) =>
  ({
    [RPC_METHODS.chatgptWatch]: () => chatGpt.status,
    [RPC_METHODS.chatgptConnect]: (input) => chatGpt.connect(input),
    [RPC_METHODS.chatgptCancel]: () => chatGpt.cancel,
    [RPC_METHODS.chatgptDisconnect]: () => chatGpt.disconnect,
    [RPC_METHODS.chatgptDismissPlanNotice]: () => chatGpt.dismissPlanNotice,
    [RPC_METHODS.githubWatch]: () => github.status,
    [RPC_METHODS.githubConnect]: () => github.connect,
    [RPC_METHODS.githubCancel]: () => github.cancel,
    [RPC_METHODS.githubDisconnect]: () => github.disconnect,
    [RPC_METHODS.githubRepositories]: () => github.repositories,
    [RPC_METHODS.websiteWatch]: () => website.status,
    [RPC_METHODS.websiteSites]: () => website.sites,
    [RPC_METHODS.websiteChoose]: ({ repository }) => website.choose(repository),
    [RPC_METHODS.websiteCreate]: (input) => website.create(input),
    [RPC_METHODS.websiteCreation]: () =>
      website.creation.pipe(
        Stream.runHead,
        Effect.map(Option.getOrElse((): WebsiteCreation => ({ _tag: "Idle" }))),
      ),
    [RPC_METHODS.websiteAddress]: ({ repository }) => website.address(repository),
    [RPC_METHODS.websiteSetAddress]: ({ repository, domain }) =>
      website.setAddress(repository, domain),
    [RPC_METHODS.websiteRemoveAddress]: ({ repository }) => website.setAddress(repository, null),
  }) satisfies Handlers;

const sessionHandlers = ({ sessions }: RpcServices) =>
  ({
    [RPC_METHODS.sessionsFind]: (input) =>
      sessions
        .find(input)
        .pipe(Effect.map((found) => (found === null ? null : publicSession(found)))),
    [RPC_METHODS.sessionsStart]: (input) => sessions.start(input).pipe(Effect.map(publicSession)),
    [RPC_METHODS.sessionsWatch]: ({ id }) => sessions.watch(id).pipe(Stream.map(publicSession)),
    [RPC_METHODS.sessionsSend]: (input) => sessions.send(input),
    [RPC_METHODS.sessionsRetry]: ({ id }) => sessions.retry(id),
    [RPC_METHODS.sessionsStop]: ({ id }) => sessions.stop(id),
    [RPC_METHODS.sessionsSendPassage]: (input) => sessions.sendPassage(input),
    [RPC_METHODS.sessionsKeepProposal]: (input) => sessions.keepProposal(input),
    [RPC_METHODS.sessionsDropProposal]: (input) => sessions.dropProposal(input),
    [RPC_METHODS.sessionsKeepPoint]: (input) => sessions.keepPoint(input),
    [RPC_METHODS.sessionsDropPoint]: (input) => sessions.dropPoint(input),
    [RPC_METHODS.sessionsRestorePoint]: (input) => sessions.restorePoint(input),
    [RPC_METHODS.sessionsAddPoint]: (input) => sessions.addPoint(input),
    [RPC_METHODS.sessionsWritePoint]: (input) => sessions.writePoint(input),
    [RPC_METHODS.sessionsAnswerProbe]: (input) => sessions.answerProbe(input),
    [RPC_METHODS.sessionsAskHint]: (input) => sessions.askHint(input),
    [RPC_METHODS.sessionsFinishProbe]: ({ id }) => sessions.finishProbe(id),
    [RPC_METHODS.sessionsGoDeeper]: (input) =>
      sessions.goDeeper(input).pipe(Effect.map(publicSession)),
    [RPC_METHODS.sessionsContinueProbe]: ({ id }) => sessions.continueProbe(id),
    [RPC_METHODS.sessionsAddPassagePoint]: (input) => sessions.addPassagePoint(input),
    [RPC_METHODS.sessionsAddBookPassagesPoint]: (input) => sessions.addBookPassagesPoint(input),
  }) satisfies Handlers;

const recallHandlers = ({ passages, cards, checks, recall }: RpcServices) =>
  ({
    [RPC_METHODS.passagesList]: ({ source }) => passages.list(source),
    [RPC_METHODS.passagesCreate]: (input) => passages.create(input),
    [RPC_METHODS.passagesUpdate]: (input) => passages.update(input),
    [RPC_METHODS.passagesDelete]: ({ id }) => passages.remove(id),
    [RPC_METHODS.cardsList]: () => cards.list.pipe(Effect.flatMap(checks.score)),
    [RPC_METHODS.cardsJudge]: ({ files }) => checks.judgeFiles(files),
    [RPC_METHODS.cardsCreate]: (input) => cards.create({ ...input, ai: false }),
    [RPC_METHODS.cardsUpdate]: (input) => cards.update(input),
    [RPC_METHODS.cardsClearAiMark]: ({ file }) => cards.clearAiMark(file),
    [RPC_METHODS.cardsDelete]: ({ file }) => cards.remove(file),
    [RPC_METHODS.recallQueue]: () => recall.queue,
    [RPC_METHODS.recallReview]: (input) => recall.review(input),
    [RPC_METHODS.recallUndoReview]: (input) => recall.undo(input),
  }) satisfies Handlers;

const writingHandlers = ({ versions, writing }: RpcServices) =>
  ({
    [RPC_METHODS.versionsWatch]: () => versions.status,
    [RPC_METHODS.versionsEndDay]: (input) => versions.endDay(input),
    [RPC_METHODS.versionsBackUpToGitHub]: (input) => versions.backUpToGitHub(input),
    [RPC_METHODS.versionsSetRemote]: (input) => versions.setRemote(input),
    [RPC_METHODS.versionsRemoveRemote]: () => versions.removeRemote,
    [RPC_METHODS.versionsSyncNow]: () => versions.syncNow,
    [RPC_METHODS.writingList]: () => writing.list,
    [RPC_METHODS.writingGet]: ({ id }) => writing.get(id),
    [RPC_METHODS.writingCreate]: (fields) => writing.create(fields),
    [RPC_METHODS.writingSave]: (input) => writing.save(input),
    [RPC_METHODS.writingReview]: ({ id }) => writing.review(id),
    [RPC_METHODS.writingTryWords]: (input) => writing.tryWords(input),
    [RPC_METHODS.writingPublish]: (input) => writing.publish(input),
    [RPC_METHODS.writingMarkPublished]: (input) => writing.markPublished(input),
    [RPC_METHODS.writingClearPublished]: ({ id }) => writing.clearPublished(id),
  }) satisfies Handlers;

export const layer = GloseRpcGroup.toLayer(
  Effect.gen(function* () {
    const services: RpcServices = {
      info: yield* ServerInfo.ServerInfo,
      settings: yield* Settings.Settings,
      debugReports: yield* DebugReports.DebugReports,
      setup: yield* Setup.Setup,
      vaults: yield* Vaults.Vaults,
      sources: yield* Sources.Sources,
      graph: yield* Graph.Graph,
      notes: yield* Notes.Notes,
      passages: yield* Passages.Passages,
      catalog: yield* Catalog.Catalog,
      videos: yield* Videos.Videos,
      chatGpt: yield* ChatGpt.ChatGpt,
      sessions: yield* Sessions.Sessions,
      reset: yield* SourceReset.SourceReset,
      cards: yield* Cards.Cards,
      checks: yield* CardChecks.CardChecks,
      recall: yield* Recall.Recall,
      versions: yield* Versions.Versions,
      github: yield* GitHub.GitHub,
      writing: yield* Writing.Writing,
      website: yield* Website.Website,
      readingLists: yield* ReadingLists.ReadingLists,
      courses: yield* Courses.Courses,
    };
    return GloseRpcGroup.of({
      ...settingsHandlers(services),
      ...sourceHandlers(services),
      ...noteHandlers(services),
      ...readingHandlers(services),
      ...accountHandlers(services),
      ...sessionHandlers(services),
      ...recallHandlers(services),
      ...writingHandlers(services),
    });
  }),
);
