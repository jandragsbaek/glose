import {
  AI_TRY_WORDS,
  type AskTryWords,
  keepTryWords,
  MAX_SUGGESTED_WORDS,
  TryWords,
  TryWordsUnavailable,
  tryWordCount,
} from "@glose/contracts";
import * as Effect from "effect/Effect";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import type { Responses } from "../chatgpt/Responses.ts";
import { askStructured, strictObject } from "../chatgpt/structured.ts";

interface AiAccess {
  readonly aiAccess: Effect.Effect<
    { readonly token: Redacted.Redacted; readonly model: string },
    "failed" | "off"
  >;
  readonly responses: Responses["Service"];
}

export const TRY_WORDS_INSTRUCTIONS = `You help a person who writes in their own words. They chose a word, or a few words, in one of their sentences and want other ways to say just that part.

You never write, rewrite or continue their sentence. You suggest only what could stand in place of the chosen words.

Suggest up to ${MAX_SUGGESTED_WORDS} replacements. Each one:
- replaces only the chosen words, so the sentence still reads correctly with it in their place (grammar, tense, number, article);
- keeps the tone of the sentence, and keeps its meaning or offers a nearby shade of it;
- is at most ${AI_TRY_WORDS} words, with no quotes and none of the words around it;
- is not one of the tries the writer already has;
- is in the language of the sentence.

The most useful replacement comes first.`;

const TRY_WORDS_SCHEMA = strictObject({
  words: { type: "array", items: { type: "string" } },
});

const decodeTryWords = Schema.decodeUnknownEffect(Schema.fromJsonString(TryWords));

export const tryWords = Effect.fn("Writing.tryWords")(function* (
  deps: AiAccess,
  input: AskTryWords,
) {
  if (tryWordCount(input.text) > AI_TRY_WORDS) {
    return yield* new TryWordsUnavailable({ reason: "too-long" });
  }
  const { token, model } = yield* deps.aiAccess.pipe(
    Effect.mapError((reason) => new TryWordsUnavailable({ reason })),
  );
  const answer = yield* askStructured(deps.responses, {
    token,
    model,
    instructions: TRY_WORDS_INSTRUCTIONS,
    input: [
      `=== The sentence (language: ${input.language}) ===`,
      input.sentence,
      "",
      "=== The chosen words ===",
      input.text,
      "",
      "=== The tries the writer already has ===",
      ...input.tries,
    ].join("\n"),
    name: "try_words",
    schema: TRY_WORDS_SCHEMA,
    decode: decodeTryWords,
  }).pipe(
    Effect.tapError((error) => Effect.logWarning("Try words failed", error)),
    Effect.mapError(() => new TryWordsUnavailable({ reason: "failed" })),
  );
  return { words: keepTryWords(answer.words, input.text, input.tries) };
});
