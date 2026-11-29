import { GloseRpcGroup, PageRefused, publicSession, RPC_METHODS } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import * as CardChecks from "./cards/CardChecks.ts";
import * as Cards from "./cards/Cards.ts";
import * as Catalog from "./catalog/Catalog.ts";
import * as Videos from "./catalog/Videos.ts";
import * as ChatGpt from "./chatgpt/ChatGpt.ts";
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
import * as Versions from "./versions/Versions.ts";
import * as Writing from "./writing/Writing.ts";

export const layer = GloseRpcGroup.toLayer(
  Effect.gen(function* () {
    const info = yield* ServerInfo.ServerInfo;
    const settings = yield* Settings.Settings;
    const setup = yield* Setup.Setup;
    const sources = yield* Sources.Sources;
    const graph = yield* Graph.Graph;
    const notes = yield* Notes.Notes;
    const passages = yield* Passages.Passages;
    const catalog = yield* Catalog.Catalog;
    const videos = yield* Videos.Videos;
    const chatGpt = yield* ChatGpt.ChatGpt;
    const sessions = yield* Sessions.Sessions;
    const reset = yield* SourceReset.SourceReset;
    const cards = yield* Cards.Cards;
    const checks = yield* CardChecks.CardChecks;
    const recall = yield* Recall.Recall;
    const versions = yield* Versions.Versions;
    const github = yield* GitHub.GitHub;
    const writing = yield* Writing.Writing;
    const readingLists = yield* ReadingLists.ReadingLists;
    const courses = yield* Courses.Courses;
    return GloseRpcGroup.of({
      [RPC_METHODS.serverInfo]: () => info.get,
      [RPC_METHODS.settingsGet]: () => settings.get,
      [RPC_METHODS.settingsSetLanguage]: ({ language }) => settings.setLanguage(language),
      [RPC_METHODS.setupComplete]: (input) => setup.complete(input),
      [RPC_METHODS.setupCheckRemote]: ({ url }) => setup.checkRemote(url),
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
      [RPC_METHODS.graphRead]: () => graph.read,
      [RPC_METHODS.notesSave]: (input) => notes.save(input),
      [RPC_METHODS.notesGrow]: ({ id, growth }) => notes.grow(id, growth),
      [RPC_METHODS.notesTend]: ({ id }) => notes.tend(id),
      [RPC_METHODS.peopleCreate]: (person) => notes.createPerson(person),
      [RPC_METHODS.graphSetProperty]: (input) => notes.setProperty(input),
      [RPC_METHODS.notesCreate]: (input) => sessions.createNote(input),
      [RPC_METHODS.notesExtend]: (input) => sessions.extendNote(input),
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
      [RPC_METHODS.versionsWatch]: () => versions.status,
      [RPC_METHODS.versionsEndDay]: (input) => versions.endDay(input),
      [RPC_METHODS.versionsBackUpToGitHub]: (input) => versions.backUpToGitHub(input),
      [RPC_METHODS.versionsSetRemote]: (input) => versions.setRemote(input),
      [RPC_METHODS.versionsRemoveRemote]: () => versions.removeRemote,
      [RPC_METHODS.settingsSetSiteFolder]: ({ siteFolder }) => settings.setSiteFolder(siteFolder),
      [RPC_METHODS.writingList]: () => writing.list,
      [RPC_METHODS.writingGet]: ({ id }) => writing.get(id),
      [RPC_METHODS.writingCreate]: (fields) => writing.create(fields),
      [RPC_METHODS.writingSave]: (input) => writing.save(input),
      [RPC_METHODS.writingReview]: ({ id }) => writing.review(id),
      [RPC_METHODS.writingTryWords]: (input) => writing.tryWords(input),
      [RPC_METHODS.writingPublish]: (input) => writing.publish(input),
    });
  }),
);
