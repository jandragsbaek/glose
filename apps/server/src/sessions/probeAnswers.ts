import { type Confidence, openQuestion, QuestionNotOpen, SessionBusy } from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as Semaphore from "effect/Semaphore";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { Load } from "./liveSession.ts";
import * as Probe from "./probe.ts";
import type { SessionStore } from "./sessionStore.ts";
import type * as SessionTurn from "./sessionTurn.ts";

interface ProbeDeps {
  readonly load: Load;
  readonly save: SessionStore["save"];
  readonly deciding: Semaphore.Semaphore;
  readonly beginTurn: Effect.Success<ReturnType<typeof SessionTurn.make>>["beginTurn"];
}

interface ProbeAnswerAsked {
  readonly id: string;
  readonly question: number;
  readonly reasoning: string;
  readonly answer: string;
  readonly teachMe: boolean;
  readonly choice?: ReadonlyArray<number>;
  readonly confidence?: Confidence;
}

const answerProbe = Effect.fn("Sessions.answerProbe")(
  function* (
    { load, beginTurn }: ProbeDeps,
    { id, question, reasoning, answer, teachMe, choice, confidence }: ProbeAnswerAsked,
  ) {
    const session = yield* load(id);
    const view = yield* SubscriptionRef.get(session.view);
    const open = view.kind === "probe" ? openQuestion(view.entries) : null;
    if (open === null || open.number !== question) {
      return yield* new QuestionNotOpen({ id, question });
    }
    const picked = teachMe ? undefined : Probe.validChoice(open, choice);
    if (!teachMe && (open.choice === undefined ? answer === "" : picked === undefined)) {
      return yield* new QuestionNotOpen({ id, question });
    }
    const entry = {
      _tag: "ProbeAnswer" as const,
      question,
      reasoning,
      answer: teachMe || open.choice !== undefined ? "" : answer,
      teachMe,
      ...(picked === undefined ? {} : { choice: picked }),
      ...(teachMe || confidence === undefined ? {} : { confidence }),
    };
    return yield* beginTurn(
      session,
      [entry],
      [{ type: "message", role: "user", content: Probe.answerMessage(entry, open) }],
    );
  },
  (effect, { deciding }) => deciding.withPermit(effect),
);

const askHint = Effect.fn("Sessions.askHint")(
  function* (
    { load, beginTurn }: ProbeDeps,
    { id, question }: { readonly id: string; readonly question: number },
  ) {
    const session = yield* load(id);
    const view = yield* SubscriptionRef.get(session.view);
    const open = view.kind === "probe" ? openQuestion(view.entries) : null;
    if (open === null || open.number !== question) {
      return yield* new QuestionNotOpen({ id, question });
    }
    return yield* beginTurn(
      session,
      [{ _tag: "ProbeHintAsked", question }],
      [{ type: "message", role: "user", content: Probe.hintMessage(question) }],
    );
  },
  (effect, { deciding }) => deciding.withPermit(effect),
);

const finishProbe = Effect.fn("Sessions.finishProbe")(
  function* ({ load, save }: ProbeDeps, id: string) {
    const session = yield* load(id);
    const at = yield* Clock.currentTimeMillis;
    const finished = yield* SubscriptionRef.modify(session.view, (view) => {
      if (view.working) return ["busy" as const, view];
      if (view.entries.some((entry) => entry._tag === "ProbeFinished")) {
        return ["already" as const, view];
      }
      return [
        "now" as const,
        {
          ...view,
          problem: null,
          entries: [...view.entries, { _tag: "ProbeFinished" as const, at }],
        },
      ];
    });
    if (finished === "busy") return yield* new SessionBusy({ id });
    return yield* finished === "now" ? save(session) : Effect.void;
  },
  (effect, { deciding }) => deciding.withPermit(effect),
);

export const make = (deps: ProbeDeps) => ({
  answerProbe: (asked: ProbeAnswerAsked) => answerProbe(deps, asked),
  askHint: (asked: { readonly id: string; readonly question: number }) => askHint(deps, asked),
  finishProbe: (id: string) => finishProbe(deps, id),
});
