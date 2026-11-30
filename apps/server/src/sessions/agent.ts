import type { SessionEntry, SessionTool } from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import {
  type OutputItem,
  type ResponseEvent,
  Responses,
  ResponsesError,
} from "../chatgpt/Responses.ts";

export type InputItem = Readonly<Record<string, unknown>>;

export interface AgentTool {
  readonly name: string;
  readonly entry: SessionTool | null;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly detail?: (args: unknown) => string | undefined;
  readonly run: (args: unknown) => Effect.Effect<unknown>;
}

export const NAMESPACE = "glose";

export const MAX_ROUNDS = 12;

const FunctionCall = Schema.Struct({
  type: Schema.Literal("function_call"),
  call_id: Schema.String,
  name: Schema.String,
  arguments: Schema.String,
  namespace: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
const decodeFunctionCall = Schema.decodeUnknownOption(FunctionCall);

const AssistantMessage = Schema.Struct({
  type: Schema.Literal("message"),
  role: Schema.Literal("assistant"),
  content: Schema.Array(
    Schema.Struct({ type: Schema.String, text: Schema.optionalKey(Schema.String) }),
  ),
});
const decodeAssistantMessage = Schema.decodeUnknownOption(AssistantMessage);

const decodeArguments = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const ReasoningItem = Schema.Struct({
  type: Schema.Literal("reasoning"),
  summary: Schema.optionalKey(
    Schema.Array(Schema.Struct({ type: Schema.String, text: Schema.optionalKey(Schema.String) })),
  ),
});
const decodeReasoningItem = Schema.decodeUnknownOption(ReasoningItem);

const summaryText = (item: OutputItem) =>
  Option.flatMap(decodeReasoningItem(item), (reasoning) => {
    const text = (reasoning.summary ?? [])
      .filter((part) => part.type === "summary_text")
      .map((part) => (part.text ?? "").trim())
      .filter((part) => part !== "")
      .join("\n\n");
    return text === "" ? Option.none() : Option.some(text);
  });

const refusesSummaries = (error: ResponsesError) =>
  (error.status === 400 || error.status === null) &&
  /reasoning/iu.test(`${error.code ?? ""} ${error.detail}`);

const toInput = ({ id: _id, ...item }: OutputItem): InputItem => item;

const WebSearchCall = Schema.Struct({
  type: Schema.Literal("web_search_call"),
  action: Schema.optionalKey(
    Schema.Struct({ type: Schema.String, query: Schema.optionalKey(Schema.String) }),
  ),
});
const decodeWebSearchCall = Schema.decodeUnknownOption(WebSearchCall);

const refusesWebSearch = (error: ResponsesError) =>
  (error.status === 400 || error.status === 403 || error.status === null) &&
  /web[_ ]search/iu.test(`${error.code ?? ""} ${error.detail}`);

export interface WebSearch {
  readonly onRefused: Effect.Effect<ReadonlyArray<InputItem>>;
}

const messageText = (item: OutputItem) =>
  Option.map(decodeAssistantMessage(item), (message) =>
    message.content
      .filter((part) => part.type === "output_text")
      .map((part) => part.text ?? "")
      .join(""),
  );

export interface Turn {
  readonly token: Redacted.Redacted;
  readonly model: string;
  readonly instructions: string;
  readonly tools: ReadonlyArray<AgentTool>;
  readonly items: ReadonlyArray<InputItem>;
  readonly onDelta: (delta: string) => Effect.Effect<void>;
  readonly onEntry: (entry: SessionEntry) => Effect.Effect<void>;
  readonly onItems: (items: ReadonlyArray<InputItem>) => Effect.Effect<void>;
  readonly summaries: boolean;
  readonly onSummariesRefused: Effect.Effect<void>;
  readonly webSearch?: WebSearch | null;
  readonly maxRounds?: number;
  readonly onOutput?: (output: ReadonlyArray<OutputItem>) => void;
}

interface Running {
  readonly turn: Turn;
  readonly responses: Responses["Service"];
  readonly tools: ReadonlyMap<string, AgentTool>;
  readonly toolSpec: InputItem;
  readonly items: Array<InputItem>;
  summaries: boolean;
  webSearch: WebSearch | null;
}

interface Round {
  output: Array<OutputItem>;
  completed: boolean;
}

const toolSpecOf = (tools: ReadonlyArray<AgentTool>): InputItem => ({
  type: "namespace",
  name: NAMESPACE,
  description: "Glose: the user's Sources, Notes and Cards.",
  tools: tools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
    strict: true,
  })),
});

const requestBody = ({ turn, items, toolSpec, webSearch }: Running, withSummaries: boolean) => ({
  model: turn.model,
  instructions: turn.instructions,
  input: items,
  tools: [
    ...(turn.tools.length === 0 ? [] : [toolSpec]),
    ...(webSearch === null ? [] : [{ type: "web_search" }]),
  ],
  tool_choice: "auto",
  parallel_tool_calls: false,
  ...(withSummaries ? { reasoning: { summary: "auto" } } : {}),
  include: [
    "reasoning.encrypted_content",
    ...(webSearch === null ? [] : ["web_search_call.action.sources"]),
  ],
  store: false,
  stream: true,
});

const thinkingOf = (turn: Turn, item: OutputItem, started: number) =>
  Option.match(summaryText(item), {
    onNone: () => Effect.void,
    onSome: (text) =>
      Clock.currentTimeMillis.pipe(
        Effect.flatMap((now) => turn.onEntry({ _tag: "Thinking", text, ms: now - started })),
      ),
  });

const itemDone = (turn: Turn, item: OutputItem, started: number) => {
  const search = decodeWebSearchCall(item);
  if (Option.isSome(search)) {
    const query = search.value.action?.query;
    return turn.onEntry({
      _tag: "ToolUse",
      tool: "search-web",
      ...(query === undefined || query.trim() === "" ? {} : { detail: query.trim() }),
    });
  }
  return Option.match(messageText(item), {
    onSome: (text) => turn.onEntry({ _tag: "AiMessage", text }),
    onNone: () => thinkingOf(turn, item, started),
  });
};

const onEvent = (turn: Turn, round: Round, started: number) => (event: ResponseEvent) => {
  if (event._tag === "TextDelta") return turn.onDelta(event.delta);
  if (event._tag === "ItemDone") {
    round.output.push(event.item);
    return itemDone(turn, event.item, started);
  }
  round.completed = true;
  return Effect.void;
};

const request = Effect.fn("agent.request")(function* (
  running: Running,
  round: Round,
  withSummaries: boolean,
) {
  round.output = [];
  const started = yield* Clock.currentTimeMillis;
  yield* running.responses
    .stream(running.turn.token, requestBody(running, withSummaries))
    .pipe(Stream.runForEach(onEvent(running.turn, round, started)));
});

const offWebSearch = Effect.fn("agent.offWebSearch")(function* (
  running: Running,
  round: Round,
  search: WebSearch,
) {
  running.webSearch = null;
  running.items.push(...(yield* search.onRefused));
  yield* request(running, round, running.summaries);
});

const requestRound = (running: Running, round: Round) =>
  request(running, round, running.summaries).pipe(
    Effect.catchIf(
      (error) => running.summaries && round.output.length === 0 && refusesSummaries(error),
      () => {
        running.summaries = false;
        return running.turn.onSummariesRefused.pipe(Effect.andThen(request(running, round, false)));
      },
    ),
    Effect.catchIf(
      (error) => running.webSearch !== null && round.output.length === 0 && refusesWebSearch(error),
      () =>
        running.webSearch === null ? Effect.void : offWebSearch(running, round, running.webSearch),
    ),
  );

const runTool = Effect.fn("agent.runTool")(function* (
  { turn, tools }: Running,
  call: typeof FunctionCall.Type,
) {
  const tool = tools.get(call.name);
  const args = decodeArguments(call.arguments);
  if (tool !== undefined && tool.entry !== null) {
    const detail = Option.isSome(args) ? tool.detail?.(args.value) : undefined;
    yield* turn.onEntry({
      _tag: "ToolUse",
      tool: tool.entry,
      ...(detail === undefined || detail === "" ? {} : { detail }),
    });
  }
  const result =
    tool === undefined
      ? { error: `There is no tool named ${call.name}.` }
      : yield* Option.match(args, {
          onNone: () => Effect.succeed({ error: "The arguments are not valid JSON." }),
          onSome: tool.run,
        });
  return {
    type: "function_call_output",
    call_id: call.call_id,
    output: JSON.stringify(result),
  };
});

const runRound = Effect.fn("agent.round")(function* (running: Running) {
  const round: Round = { output: [], completed: false };
  yield* requestRound(running, round);
  if (!round.completed) {
    return yield* new ResponsesError({ status: null, code: null, detail: "stream ended early" });
  }
  running.turn.onOutput?.(round.output);
  const results: Array<InputItem> = [];
  for (const item of round.output) {
    const call = decodeFunctionCall(item);
    if (Option.isSome(call)) results.push(yield* runTool(running, call.value));
  }
  running.items.push(...round.output.map(toInput), ...results);
  yield* running.turn.onItems([...running.items]);
  return results.length === 0;
});

export const runTurn = Effect.fn("agent.runTurn")(function* (turn: Turn) {
  const running: Running = {
    turn,
    responses: yield* Responses,
    tools: new Map(turn.tools.map((tool) => [tool.name, tool])),
    toolSpec: toolSpecOf(turn.tools),
    items: [...turn.items],
    summaries: turn.summaries,
    webSearch: turn.webSearch ?? null,
  };
  for (let round = 0; round < (turn.maxRounds ?? MAX_ROUNDS); round++) {
    const done = yield* runRound(running);
    if (done) return running.items;
  }
  return yield* new ResponsesError({ status: null, code: null, detail: "too many tool rounds" });
});
