import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { READING_LISTS_FOLDER } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as ReadingLists from "../vault/ReadingLists.ts";
import * as Sources from "../vault/Sources.ts";
import {
  afterTurn,
  answer,
  MODEL_LIST,
  MODELS,
  RESPONSES,
  setUpWithPages,
  toolCall,
} from "../testkit/sessions.ts";
import { PAGE_A, PAGE_B, searchThenRead, URL_A, URL_B } from "../testkit/research.ts";
import { Sessions } from "./Sessions.ts";

const QUESTION = "Does testing yourself beat rereading?";

const proposeList = toolCall("propose_pages", {
  pages: [
    {
      url: URL_A,
      place: "start",
      kind: "web",
      why: "A clear start.",
      quotes: [
        "Students who tested themselves remembered more a week later than students who reread.",
      ],
    },
    {
      url: URL_B,
      place: "deeper",
      kind: "web",
      why: "Where it does not hold.",
      quotes: ["For simple facts read once, rereading did as well as a test."],
    },
  ],
});

it.layer(NodeServices.layer)("Sessions: a Reading list", (it) => {
  it.effect("finds pages in an order, keeps one as a Source at once, and lists it", () =>
    Effect.gen(function* () {
      const { fake, layer, vaultFolder, bodies } = yield* setUpWithPages(
        new Map([
          [URL_A, PAGE_A],
          [URL_B, PAGE_B],
        ]),
      );
      fake.answer(MODELS, MODEL_LIST, MODEL_LIST);
      fake.answer(
        RESPONSES,
        searchThenRead,
        proposeList,
        answer("Two pages: a start and a limit."),
        answer("Nothing more to add."),
      );

      const { list, session, kept, again } = yield* Effect.gen(function* () {
        const sessions = yield* Sessions;
        const lists = yield* ReadingLists.ReadingLists;
        const list = yield* lists.create({ question: QUESTION, known: "I reread my notes." });
        const started = yield* sessions.startReadingList(list);
        yield* afterTurn(started.id);
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const file = path.join(vaultFolder, READING_LISTS_FOLDER, `${list.id}.md`);
        yield* fs.writeFileString(file, `${yield* fs.readFileString(file)}\nMy own line.\n`);
        const kept = yield* sessions.keepReadingPage({ list: list.id, page: "w1" });
        const again = yield* sessions.keepReadingPage({ list: list.id, page: "w1" });
        yield* sessions.dropReadingPage({ list: list.id, page: "w2" });
        yield* sessions.findMorePages({ list: list.id, text: "On exams." });
        return { list, session: yield* afterTurn(started.id), kept, again };
      }).pipe(Effect.provide(layer));

      const [first, , , more] = bodies();
      assert.isDefined(first);
      assert.isDefined(more);
      assert.deepStrictEqual(
        first.tools.map((tool) => tool.type),
        ["namespace", "web_search"],
      );
      assert.notInclude(JSON.stringify(first.tools), "read_note");
      assert.include(JSON.stringify(first.tools), '"place"');
      const kickoff = String(first.input.at(-1)?.["content"]);
      assert.include(kickoff, `My question: ${QUESTION}`);
      assert.include(kickoff, "What I already know: I reread my notes.");
      assert.include(JSON.stringify(more.input), "Find more pages for my reading list. On exams.");
      const decided = more.input.find((item) => item["role"] === "developer");
      assert.strictEqual(
        String(decided?.["content"]),
        "Since your last answer, the user decided on the pages you proposed:\n- Kept page 1.\n- Dropped page 2.",
      );

      const pages = session.entries.flatMap((entry) =>
        entry._tag === "FoundPages" ? entry.pages : [],
      );
      assert.deepStrictEqual(
        pages.map(({ id, place, minutes, state }) => ({ id, place, minutes, state })),
        [
          { id: "w1", place: "start", minutes: 1, state: "kept" },
          { id: "w2", place: "deeper", minutes: 1, state: "dropped" },
        ],
      );

      const sources = yield* Effect.gen(function* () {
        return yield* (yield* Sources.Sources).list;
      }).pipe(Effect.provide(layer));
      const source = sources.find((other) => other.url === URL_A);
      assert.isDefined(source);
      assert.strictEqual(source.kind, "article");
      assert.isTrue(source.hasText);
      assert.isFalse(sources.some((other) => other.url === URL_B));
      assert.strictEqual(pages[0]?.source, source.id);

      assert.strictEqual(list.id, "Does testing yourself beat rereading");
      assert.deepStrictEqual(kept.readings, [{ source: source.id, place: "start", minutes: 1 }]);
      assert.deepStrictEqual(again.readings, kept.readings);

      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const file = yield* fs.readFileString(
        path.join(vaultFolder, READING_LISTS_FOLDER, `${list.id}.md`),
      );
      assert.include(file, "glose: reading-list");
      assert.include(file, `question: ${QUESTION}`);
      assert.include(file, `- source: "[[${source.id}]]"\n    place: start\n    minutes: 1`);
      assert.include(
        file,
        `# ${QUESTION}\n\nWhat I already know: I reread my notes.\n\nMy own line.`,
      );
    }),
  );
});
