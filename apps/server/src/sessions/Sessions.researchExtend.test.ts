import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import {
  afterTurn,
  answer,
  MODEL_LIST,
  MODELS,
  NOTE,
  RESPONSES,
  setUpWithPages,
  toolCall,
} from "../testkit/sessions.ts";
import { PAGE_A, proposePages, searchThenRead, URL_A } from "../testkit/research.ts";
import { Sessions } from "./Sessions.ts";

const EXTENDED = "new-zealand";
const OWN_WORDS = "My café notes say retrieval felt harder but stuck.";
const OLD_FOOTNOTE = "[^q1]: “Old words from a book” [[Some Source]], ¶ 3";
const BODY = `${OWN_WORDS}[^q1]\n\nRelated: [[Elsewhere]]\n\n${OLD_FOOTNOTE}\n`;
const QUOTE =
  "Students who tested themselves remembered more a week later than students who reread.";

it.layer(NodeServices.layer)("Sessions: research to extend a saved Note", (it) => {
  it.effect(
    "sends the web search only the chosen words, and adds cited quotes after the Note's own",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { fake, layer, vaultFolder, bodies } = yield* setUpWithPages(
          new Map([[URL_A, PAGE_A]]),
        );
        const file = path.join(vaultFolder, `${EXTENDED}.md`);
        yield* fs.writeFileString(file, `---\nglose: note\ngrowth: sprout\n---\n\n${BODY}`);
        fake.answer(MODELS, MODEL_LIST, MODEL_LIST);
        fake.answer(
          RESPONSES,
          searchThenRead,
          proposePages,
          answer("One strong page."),
          toolCall("propose_links", { links: [{ note: NOTE, why: "Both are about memory." }] }),
          answer(""),
          answer("Searched again."),
        );

        const saved = yield* Effect.gen(function* () {
          const sessions = yield* Sessions;
          const started = yield* sessions.startResearch({
            draft: EXTENDED,
            ask: "bridge",
            title: "testing effect",
            text: OWN_WORDS,
            question: "Does it last?",
            notes: [NOTE, "Elsewhere"],
          });
          const session = yield* afterTurn(started.id);
          yield* sessions.keepPage({ id: session.id, page: "w1" });
          const name = yield* sessions.extendNote({
            note: {
              id: EXTENDED,
              title: EXTENDED,
              aiTitle: false,
              page: null,
              body: `${BODY}\nA week later the tested group still knew more.[^q2]`,
              aiNote: false,
            },
            session: session.id,
            quotes: [{ page: "w1", paragraph: 2, text: QUOTE, label: "q2" }],
            links: [NOTE],
          });
          yield* sessions.startResearch({
            draft: EXTENDED,
            ask: "learn",
            title: "testing effect",
            text: "",
            question: "",
            notes: [],
          });
          yield* afterTurn(session.id);
          return name;
        }).pipe(Effect.provide(layer));

        const [first] = bodies();
        const last = bodies().at(-1);
        assert.isDefined(first);
        assert.isDefined(last);
        const again = JSON.stringify(last.input.slice(-2));
        assert.include(again, "Saved the Note with their new words, citing 1 kept page.");
        assert.notInclude(again, EXTENDED);
        assert.notInclude(again, "Author 2024");
        const sent = JSON.stringify(first.input);
        assert.include(sent, "testing effect");
        assert.include(sent, "Does it last?");
        assert.notInclude(sent, "café");
        assert.notInclude(sent, NOTE);
        assert.notInclude(sent, "connects two of their Notes");

        assert.strictEqual(saved, EXTENDED);
        const markdown = yield* fs.readFileString(file);
        assert.include(markdown, `${OWN_WORDS}[^q1]`);
        assert.include(markdown, `Related: [[Elsewhere]], [[${NOTE}]]`);
        assert.include(markdown, OLD_FOOTNOTE);
        assert.include(markdown, "still knew more.[^q2]");
        assert.match(
          markdown,
          /\n\[\^q2\]: “Students who tested themselves[^”]*” \[\[[^\]]+\]\], ¶ 2\n$/u,
        );
        assert.include(markdown, "growth: sprout");
      }),
  );

  it.effect("refuses research for a Note that is not in the Graph", () =>
    Effect.gen(function* () {
      const { layer } = yield* setUpWithPages(new Map());
      const error = yield* Effect.gen(function* () {
        return yield* (yield* Sessions).startResearch({
          draft: "No such Note",
          ask: "learn",
          title: "anything",
          text: "",
          question: "",
          notes: [],
        });
      }).pipe(Effect.provide(layer), Effect.flip);
      assert.strictEqual(error._tag, "NoteNotFound");
    }),
  );
});
