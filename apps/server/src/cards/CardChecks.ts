import {
  AI_CHECKS,
  type AiCheckId,
  type Card,
  type CardScore,
  type CardText,
  Check,
  VaultFolderNotSet,
  type JudgeState,
  type Language,
  linkKey,
  ruleChecks,
  type ScoredCard,
  scoreOf,
  StorageError,
  Verdict,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as NodeCrypto from "node:crypto";

import * as ChatGpt from "../chatgpt/ChatGpt.ts";
import { Responses } from "../chatgpt/Responses.ts";
import { askStructured, strictObject } from "../chatgpt/structured.ts";
import * as ServerConfig from "../config.ts";
import * as Notes from "../vault/Notes.ts";
import * as Settings from "../settings/Settings.ts";
import { writeFileAtomic } from "../storage.ts";
import * as Cards from "./Cards.ts";

type VaultError = VaultFolderNotSet | StorageError;

export interface JudgeItem extends CardText {
  readonly from: string | null;
}

export type Judged = ReadonlyArray<Check> | "off" | "failed";

export class CardChecks extends Context.Service<
  CardChecks,
  {
    readonly score: (cards: ReadonlyArray<Card>) => Effect.Effect<ReadonlyArray<ScoredCard>>;
    readonly judgeFiles: (files: ReadonlyArray<string>) => Effect.Effect<void, VaultError>;
    readonly judge: (items: ReadonlyArray<JudgeItem>) => Effect.Effect<ReadonlyArray<Judged>>;
  }
>()("glose/cards/CardChecks") {}

export const JUDGE_VERSION = 1;

export const BATCH = 10;

const NOTE_CHARS = 12_000;

const RETRY_AFTER_MS = 10 * 60 * 1000;

const LANGUAGE_NAMES: Record<Language, string> = { en: "English", da: "Danish" };

export const BLIND_INSTRUCTIONS = `You test questions for a spaced-repetition app (like Anki). Each question is shown alone, months after the person read the Note it is made from. You do not see the expected answer.

For each question, write every distinct answer that a fair grader who knows the Note would have to accept as correct.
- If only one answer fits, write one.
- If the question is broad or vague, or can be read in more than one way, write the different correct answers, one for each reading. Write at most four.
- Answers that say the same thing in other words count as one.
- Keep each answer short. Do not explain.
- Write in the language of the question.`;

export const JUDGE_INSTRUCTIONS = (
  language: Language,
) => `You check Cards for a spaced-repetition app (like Anki), against what research says a good Card is (Wozniak's rules of formulating knowledge, Matuschak's properties of good prompts). A Card is a question and its expected answer, reviewed for years.

For each Card you get its question, its expected answer, its Note, and the blind answers: answers another reader gave to the question alone, without seeing the expected answer.

Give each Check a verdict: pass, warn or fail.
- one-answer: The question has one exact correct answer, the expected one. Use the blind answers. Fail if they hold two or more different correct answers, or if they differ in substance from the expected answer, so a reader who answers well would be marked wrong. Warn if they agree on the substance but the question leaves the reader unsure what form or detail the answer needs.
- specific: The question is precise. It says exactly what to recall and is not too broad or vague. Fail for a question about a whole topic ("What about X?", "Explain X", "What is important about X?"). Warn when the reader has to guess which aspect of the subject is asked for.
- self-contained: A reader who sees only the Card, months later and without the Note, knows what it asks. It names its subject and does not lean on "the text", "the author", "this" or "it" without a name. Fail when the question cannot be understood alone; warn when a cue is weak.
- one-idea: The Card asks for one fact or one idea (the minimum information principle). Fail when the answer joins two or more things that a reader could recall separately. Warn when it holds one idea with extra detail to recall.
- true-to-note: The expected answer is correct according to the Note and adds no facts that the Note does not hold. Fail for a wrong or added fact; warn for a stretch of the Note. When a Card has no Note, pass.

Judge strictly, because a weak Card costs the reader time in every Review for years. Do not invent faults: a Card that does its job passes.

For warn or fail, write a note: one short sentence in ${LANGUAGE_NAMES[language]} that says what is wrong and how to fix it, at most 25 words. For pass, write an empty note.`;

const VerdictNote = Schema.Struct({ verdict: Verdict, note: Schema.String });

const BlindAnswers = Schema.Struct({
  cards: Schema.Array(Schema.Struct({ id: Schema.String, answers: Schema.Array(Schema.String) })),
});
const Judgements = Schema.Struct({
  cards: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      checks: Schema.Struct({
        "one-answer": VerdictNote,
        specific: VerdictNote,
        "self-contained": VerdictNote,
        "one-idea": VerdictNote,
        "true-to-note": VerdictNote,
      }),
    }),
  ),
});

const BLIND_SCHEMA = strictObject({
  cards: {
    type: "array",
    items: strictObject({
      id: { type: "string" },
      answers: { type: "array", items: { type: "string" } },
    }),
  },
});

const VERDICT_SCHEMA = strictObject({
  verdict: { type: "string", enum: ["pass", "warn", "fail"] },
  note: { type: "string" },
});

const JUDGE_SCHEMA = strictObject({
  cards: {
    type: "array",
    items: strictObject({
      id: { type: "string" },
      checks: strictObject(Object.fromEntries(AI_CHECKS.map((id) => [id, VERDICT_SCHEMA]))),
    }),
  },
});

const CacheFile = Schema.Struct({
  version: Schema.Literal(1),
  entries: Schema.Record(Schema.String, Schema.Array(Check)),
});
const decodeBlind = Schema.decodeUnknownEffect(Schema.fromJsonString(BlindAnswers));
const decodeJudgements = Schema.decodeUnknownEffect(Schema.fromJsonString(Judgements));

const CacheJson = Schema.fromJsonString(CacheFile);
const decodeCache = Schema.decodeUnknownEffect(CacheJson);
const encodeCache = Schema.encodeEffect(CacheJson);

const noteBlock = (name: string, text: string) =>
  `=== Note: ${name} ===\n${text.length > NOTE_CHARS ? `${text.slice(0, NOTE_CHARS)}\n[…]` : text}`;

type Known = Map<string, ReadonlyArray<Check>>;

type NoteTexts = ReadonlyMap<string, { readonly name: string; readonly text: string }>;

interface Checker {
  readonly fs: FileSystem.FileSystem;
  readonly dataDir: string;
  readonly cacheFile: string;
  readonly settings: Settings.Settings["Service"];
  readonly vaultNotes: Notes.Notes["Service"];
  readonly chatGpt: ChatGpt.ChatGpt["Service"];
  readonly responses: Responses["Service"];
  readonly failures: Map<string, number>;
  cache: Known | null;
}

const loadCache = Effect.fn("CardChecks.loadCache")(function* (checker: Checker) {
  if (checker.cache !== null) return checker.cache;
  const read = yield* checker.fs
    .readFileString(checker.cacheFile)
    .pipe(Effect.flatMap(decodeCache), Effect.option);
  const loaded: Known = new Map(
    Option.match(read, { onNone: () => [], onSome: (file) => Object.entries(file.entries) }),
  );
  checker.cache = loaded;
  return loaded;
});

const saveCache = Effect.fn("CardChecks.saveCache")(
  function* (checker: Checker) {
    if (checker.cache === null) return;
    yield* checker.fs.makeDirectory(checker.dataDir, { recursive: true });
    const json = yield* encodeCache({ version: 1, entries: Object.fromEntries(checker.cache) });
    yield* writeFileAtomic(checker.fs, checker.cacheFile, json);
  },
  Effect.catch((error) => Effect.logWarning("Card Checks not saved", error)),
);

const languageOf = ({ settings }: Checker) =>
  settings.get.pipe(
    Effect.map(({ settings }) => settings.language ?? "en"),
    Effect.orElseSucceed((): Language => "en"),
  );

const noteTexts = ({ vaultNotes }: Checker, items: ReadonlyArray<JudgeItem>) =>
  vaultNotes.named(items.flatMap((item) => (item.from === null ? [] : [item.from]))).pipe(
    Effect.map(
      (nodes) =>
        new Map(nodes.map((node) => [linkKey(node.id), { name: node.id, text: node.body }])),
    ),
    Effect.orElseSucceed(() => new Map<string, { name: string; text: string }>()),
  );

const connectedOf = ({ chatGpt }: Checker) =>
  chatGpt.status.pipe(
    Stream.runHead,
    Effect.map((status) =>
      Option.match(status, {
        onNone: () => false,
        onSome: (now) => now._tag === "Connected" && now.planUsage,
      }),
    ),
  );

const keyOf = (lang: Language, item: JudgeItem, notes: NoteTexts) => {
  const note = item.from === null ? null : (notes.get(linkKey(item.from))?.text ?? null);
  return NodeCrypto.createHash("sha256")
    .update(JSON.stringify([JUDGE_VERSION, lang, item.question, item.answer, note]))
    .digest("hex");
};

const relevant = (item: JudgeItem, checks: ReadonlyArray<Check>) =>
  item.from === null ? checks.filter((check) => check.id !== "true-to-note") : checks;

const recentlyFailed = ({ failures }: Checker, key: string, now: number) => {
  const at = failures.get(key);
  return at !== undefined && now - at < RETRY_AFTER_MS;
};

interface Pending {
  readonly key: string;
  readonly item: JudgeItem;
}

interface Batch {
  readonly token: Redacted.Redacted;
  readonly model: string;
  readonly lang: Language;
  readonly batch: ReadonlyArray<Pending>;
  readonly notes: NoteTexts;
}

const noteIn = (notes: NoteTexts, item: JudgeItem) =>
  item.from === null ? null : (notes.get(linkKey(item.from)) ?? null);

const notesTextOf = ({ batch, notes }: Batch) => {
  const used = new Map(
    batch.flatMap(({ item }) => {
      const note = noteIn(notes, item);
      return note === null ? [] : [[note.name, note.text] as const];
    }),
  );
  return used.size === 0
    ? "No Notes."
    : [...used].map(([name, text]) => noteBlock(name, text)).join("\n\n");
};

type Judgement = (typeof Judgements.Type)["cards"][number]["checks"];

const checksOf = (checks: Judgement): ReadonlyArray<Check> =>
  AI_CHECKS.map((id: AiCheckId) => ({
    id,
    verdict: checks[id].verdict,
    note:
      checks[id].verdict === "pass" || checks[id].note.trim() === ""
        ? null
        : checks[id].note.trim(),
  }));

const idOf = (index: number) => String(index + 1);

const askBlind = (checker: Checker, request: Batch) =>
  askStructured(checker.responses, {
    token: request.token,
    model: request.model,
    instructions: BLIND_INSTRUCTIONS,
    input: `${notesTextOf(request)}\n\nQuestions:\n${JSON.stringify(
      request.batch.map(({ item }, index) => ({
        id: idOf(index),
        note: noteIn(request.notes, item)?.name ?? null,
        question: item.question,
      })),
      null,
      1,
    )}`,
    name: "blind_answers",
    schema: BLIND_SCHEMA,
    decode: decodeBlind,
  });

const askChecks = (
  checker: Checker,
  request: Batch,
  blindById: ReadonlyMap<string, ReadonlyArray<string>>,
) =>
  askStructured(checker.responses, {
    token: request.token,
    model: request.model,
    instructions: JUDGE_INSTRUCTIONS(request.lang),
    input: `${notesTextOf(request)}\n\nCards:\n${JSON.stringify(
      request.batch.map(({ item }, index) => ({
        id: idOf(index),
        note: noteIn(request.notes, item)?.name ?? null,
        question: item.question,
        expectedAnswer: item.answer,
        blindAnswers: blindById.get(idOf(index)) ?? [],
      })),
      null,
      1,
    )}`,
    name: "card_checks",
    schema: JUDGE_SCHEMA,
    decode: decodeJudgements,
  });

const judgeBatch = Effect.fn("CardChecks.judgeBatch")(function* (checker: Checker, request: Batch) {
  const blind = yield* askBlind(checker, request);
  const blindById = new Map(blind.cards.map((card) => [card.id, card.answers]));
  const judged = yield* askChecks(checker, request, blindById);
  const byId = new Map(judged.cards.map((card) => [card.id, card.checks]));
  return request.batch.map((_, index): ReadonlyArray<Check> | null => {
    const checks = byId.get(idOf(index));
    return checks === undefined ? null : checksOf(checks);
  });
});

interface Waiting {
  readonly lang: Language;
  readonly notes: NoteTexts;
  readonly known: Known;
  readonly waiting: ReadonlyMap<string, JudgeItem>;
}

const waitingOf = (items: ReadonlyArray<JudgeItem>, keys: ReadonlyArray<string>, known: Known) => {
  const waiting = new Map<string, JudgeItem>();
  keys.forEach((key, index) => {
    const item = items[index];
    if (item !== undefined && !known.has(key)) waiting.set(key, item);
  });
  return waiting;
};

interface BatchResults {
  readonly batch: ReadonlyArray<Pending>;
  readonly results: ReadonlyArray<ReadonlyArray<Check> | null> | null;
  readonly now: number;
}

const keepResults = (
  { failures }: Checker,
  known: Known,
  { batch, results, now }: BatchResults,
) => {
  batch.forEach(({ key }, index) => {
    const checks = results?.[index] ?? null;
    if (checks === null) failures.set(key, now);
    else {
      known.set(key, checks);
      failures.delete(key);
    }
  });
};

const judgeWithToken = Effect.fn("CardChecks.judgeWithToken")(function* (
  checker: Checker,
  token: Redacted.Redacted,
  { lang, notes, known, waiting }: Waiting,
) {
  const model = yield* checker.responses.models(token).pipe(
    Effect.map((models) => models[0]?.slug ?? null),
    Effect.orElseSucceed(() => null),
  );
  const pending = [...waiting].map(([key, item]) => ({ key, item }));
  for (let start = 0; start < pending.length; start += BATCH) {
    const batch = pending.slice(start, start + BATCH);
    const results =
      model === null
        ? null
        : yield* judgeBatch(checker, { token, model, lang, batch, notes }).pipe(
            Effect.catch((error) =>
              Effect.logWarning("Card Checks failed", error).pipe(Effect.as(null)),
            ),
          );
    const now = yield* Clock.currentTimeMillis;
    keepResults(checker, known, { batch, results, now });
    yield* saveCache(checker);
  }
});

const judgeWaiting = Effect.fn("CardChecks.judgeWaiting")(function* (
  checker: Checker,
  waiting: Waiting,
) {
  const access = yield* checker.chatGpt.accessToken.pipe(Effect.result);
  if (access._tag === "Success") {
    yield* judgeWithToken(checker, access.success, waiting);
    return null;
  }
  const unavailable: "off" | "failed" = access.failure.reason === "unavailable" ? "failed" : "off";
  const now = yield* Clock.currentTimeMillis;
  for (const key of waiting.waiting.keys()) checker.failures.set(key, now);
  return unavailable;
});

const judgeIn = (checker: Checker, judging: Semaphore.Semaphore) =>
  Effect.fn("CardChecks.judge")(
    function* (items: ReadonlyArray<JudgeItem>) {
      const lang = yield* languageOf(checker);
      const notes = yield* noteTexts(checker, items);
      const known = yield* loadCache(checker);
      const keys = items.map((item) => keyOf(lang, item, notes));
      const waiting = waitingOf(items, keys, known);
      const unavailable =
        waiting.size > 0 ? yield* judgeWaiting(checker, { lang, notes, known, waiting }) : null;
      return items.map((item, index): Judged => {
        const checks = known.get(keys[index] ?? "");
        if (checks !== undefined) return relevant(item, checks);
        return unavailable ?? "failed";
      });
    },
    (effect) => judging.withPermit(effect),
  );

const siblingsOf = (all: ReadonlyArray<Card>) => {
  const byNote = new Map<string, Array<Card>>();
  for (const card of all) {
    const key = card.from === null ? "" : linkKey(card.from);
    byNote.set(key, [...(byNote.get(key) ?? []), card]);
  }
  return (card: Card) =>
    (byNote.get(card.from === null ? "" : linkKey(card.from)) ?? []).filter(
      (other) => other.file !== card.file,
    );
};

const judgeState = (canJudge: boolean, failed: boolean): JudgeState => {
  if (!canJudge) return "off";
  return failed ? "failed" : "pending";
};

const scoreIn = (checker: Checker) =>
  Effect.fn("CardChecks.score")(function* (all: ReadonlyArray<Card>) {
    if (all.length === 0) return [];
    const lang = yield* languageOf(checker);
    const notes = yield* noteTexts(checker, all);
    const known = yield* loadCache(checker);
    const now = yield* Clock.currentTimeMillis;
    const canJudge = yield* connectedOf(checker);
    const siblings = siblingsOf(all);
    return all.map((card): ScoredCard => {
      const rules = ruleChecks(card, siblings(card));
      const key = keyOf(lang, card, notes);
      const ai = known.get(key);
      const score: CardScore =
        ai === undefined
          ? scoreOf(rules, judgeState(canJudge, recentlyFailed(checker, key, now)))
          : scoreOf([...rules, ...relevant(card, ai)], "done");
      return { ...card, score };
    });
  });

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { dataDir } = yield* ServerConfig.ServerConfig;
  const settings = yield* Settings.Settings;
  const vaultNotes = yield* Notes.Notes;
  const cards = yield* Cards.Cards;
  const chatGpt = yield* ChatGpt.ChatGpt;
  const responses = yield* Responses;
  const checker: Checker = {
    fs,
    dataDir,
    cacheFile: path.join(dataDir, "card-checks.json"),
    settings,
    vaultNotes,
    chatGpt,
    responses,
    failures: new Map(),
    cache: null,
  };
  const judging = yield* Semaphore.make(1);
  const judge = judgeIn(checker, judging);

  return CardChecks.of({
    score: scoreIn(checker),

    judgeFiles: Effect.fn("CardChecks.judgeFiles")(function* (files) {
      const wanted = new Set(files);
      const chosen = (yield* cards.list).filter((card) => wanted.has(card.file));
      if (chosen.length > 0) yield* judge(chosen);
    }),

    judge,
  });
});

export const layer = Layer.effect(CardChecks, make);
