import type { ChoiceSelect, ResultVerdict, Session, SessionEntry } from "./session.ts";

export type TopicState =
  | "asking"
  | "known"
  | "known-after-teaching"
  | "taught"
  | "gap"
  | "unconfirmed"
  | "not-asked";

export interface TopicFinding {
  readonly topic: string;
  readonly state: TopicState;
  readonly questions: ReadonlyArray<number>;
}

type Judgment = Extract<SessionEntry, { _tag: "ProbeJudgment" }>;
type Question = Extract<SessionEntry, { _tag: "ProbeQuestion" }>;
type Answer = Extract<SessionEntry, { _tag: "ProbeAnswer" }>;

export type AnswerState = "known" | "unconfirmed" | "gap";

export const answerWords = (answer: Pick<Answer, "reasoning" | "answer">): string =>
  [answer.reasoning, answer.answer].filter((text) => text !== "").join("\n\n");

export const answerState = (
  judgment: Pick<Judgment, "reasoning" | "result">,
  answer: Pick<Answer, "confidence" | "choice"> | undefined,
): AnswerState => {
  if (judgment.result !== "right") return "gap";
  if (judgment.reasoning === "flawed" || judgment.reasoning === "partly-sound") return "gap";
  if (answer?.confidence === "guess") return "unconfirmed";
  if (judgment.reasoning === "none" && answer?.choice !== undefined) return "unconfirmed";
  return "known";
};

const topicKey = (topic: string) => topic.trim().toLowerCase();

interface Track {
  topic: string;
  questions: Array<number>;
  known: AnswerState | null;
  taughtSince: boolean;
  everTaught: boolean;
  judged: number;
}

interface Tracker {
  readonly tracks: Map<string, Track>;
  readonly byQuestion: Map<number, Track>;
  readonly answers: Map<number, Answer>;
}

type EntryOf<Tag extends SessionEntry["_tag"]> = Extract<SessionEntry, { _tag: Tag }>;

const trackOf = ({ tracks }: Tracker, topic: string) => {
  const key = topicKey(topic);
  const found = tracks.get(key);
  if (found !== undefined) return found;
  const track: Track = {
    topic: topic.trim(),
    questions: [],
    known: null,
    taughtSince: false,
    everTaught: false,
    judged: 0,
  };
  tracks.set(key, track);
  return track;
};

const followQuestion = (tracker: Tracker, entry: Question) => {
  const track = trackOf(tracker, entry.topic);
  track.questions.push(entry.number);
  tracker.byQuestion.set(entry.number, track);
};

const followAnswer = (tracker: Tracker, entry: Answer) => {
  tracker.answers.set(entry.question, entry);
  const track = tracker.byQuestion.get(entry.question);
  if (track !== undefined && entry.teachMe) {
    track.known = "gap";
    track.taughtSince = false;
  }
};

const followJudgment = (tracker: Tracker, entry: Judgment) => {
  const track = tracker.byQuestion.get(entry.question);
  if (track === undefined) return;
  const newest = entry.question >= track.judged;
  if (!newest) return;
  track.known = answerState(entry, tracker.answers.get(entry.question));
  track.taughtSince = false;
  track.judged = entry.question;
};

const followHint = (tracker: Tracker, entry: EntryOf<"ProbeHint">) => {
  const track = tracker.byQuestion.get(entry.question);
  if (track !== undefined) track.everTaught = true;
};

const followTaught = (tracker: Tracker, entry: EntryOf<"ProbeTaught">) => {
  if (entry.kind !== "gap") return;
  const track =
    (entry.question === null ? undefined : tracker.byQuestion.get(entry.question)) ??
    tracker.tracks.get(topicKey(entry.topic));
  if (track === undefined) return;
  track.taughtSince = true;
  track.everTaught = true;
};

const follow = (tracker: Tracker, entry: SessionEntry) => {
  if (entry._tag === "ProbeQuestion") followQuestion(tracker, entry);
  if (entry._tag === "ProbeAnswer") followAnswer(tracker, entry);
  if (entry._tag === "ProbeJudgment") followJudgment(tracker, entry);
  if (entry._tag === "ProbeHint") followHint(tracker, entry);
  if (entry._tag === "ProbeTaught") followTaught(tracker, entry);
};

const stateOf = (track: Track): TopicState => {
  if (track.known === null) return track.taughtSince ? "taught" : "asking";
  if (track.known === "known") return track.everTaught ? "known-after-teaching" : "known";
  return track.taughtSince ? "taught" : track.known;
};

export const probeFindings = (
  entries: ReadonlyArray<SessionEntry>,
): ReadonlyArray<TopicFinding> => {
  const tracker: Tracker = { tracks: new Map(), byQuestion: new Map(), answers: new Map() };
  for (const entry of entries) follow(tracker, entry);
  const asked = [...tracker.tracks.values()].filter((track) => track.questions.length > 0);
  const notAsked = (planOf(entries) ?? [])
    .filter((topic) => !asked.some((track) => topicKey(track.topic) === topicKey(topic)))
    .map((topic) => ({ topic, state: "not-asked" as const, questions: [] }));
  return [
    ...asked.map((track): TopicFinding => ({
      topic: track.topic,
      questions: track.questions,
      state: stateOf(track),
    })),
    ...notAsked,
  ];
};

export const planOf = (entries: ReadonlyArray<SessionEntry>): ReadonlyArray<string> | null => {
  const plan = entries.findLast(
    (entry): entry is EntryOf<"ProbePlan"> => entry._tag === "ProbePlan",
  );
  return plan === undefined ? null : plan.topics;
};

export const probeTally = (findings: ReadonlyArray<TopicFinding>) => {
  const count = (state: TopicState) => findings.filter((f) => f.state === state).length;
  return {
    known: count("known"),
    afterTeaching: count("known-after-teaching"),
    taught: count("taught"),
    open: count("gap"),
    unconfirmed: count("unconfirmed"),
    asked: findings.filter((f) => f.state !== "not-asked").length,
    topics: findings.length,
  };
};

export const judgmentsOf = (
  entries: ReadonlyArray<SessionEntry>,
  question: number,
): ReadonlyArray<Judgment> =>
  entries.filter(
    (entry): entry is Judgment => entry._tag === "ProbeJudgment" && entry.question === question,
  );

export const choiceResult = (
  select: ChoiceSelect,
  right: ReadonlyArray<number>,
  chosen: ReadonlyArray<number>,
): ResultVerdict => {
  const picked = new Set(chosen);
  const hits = right.filter((option) => picked.has(option)).length;
  if (hits === right.length && picked.size === right.length) return "right";
  if (select === "many" && hits > 0) return "partly-right";
  return "wrong";
};

const isAnswer = (entry: SessionEntry): entry is Answer => entry._tag === "ProbeAnswer";

export const publicEntries = (
  entries: ReadonlyArray<SessionEntry>,
): ReadonlyArray<SessionEntry> => {
  const finished = entries.findLastIndex((entry) => entry._tag === "ProbeFinished");
  if (finished === entries.length - 1) return entries;
  const answered = new Set(
    entries.flatMap((entry) => (entry._tag === "ProbeAnswer" ? [entry.question] : [])),
  );
  const quietFrom = Math.max(entries.findLastIndex(isAnswer), finished) + 1;
  return entries.map((entry, index) => {
    if (index <= finished) return entry;
    if (entry._tag === "Thinking" && index >= quietFrom) return { ...entry, text: "" };
    if (entry._tag !== "ProbeQuestion" || entry.choice === undefined) return entry;
    if (answered.has(entry.number)) return entry;
    const { right: _right, tests: _tests, ...shown } = entry.choice;
    return { ...entry, choice: shown } satisfies Question;
  });
};

export const publicSession = (session: Session): Session =>
  session.kind === "probe" ? { ...session, entries: publicEntries(session.entries) } : session;

export const openQuestion = (entries: ReadonlyArray<SessionEntry>): Question | null => {
  if (entries.some((entry) => entry._tag === "ProbeFinished")) return null;
  const last = entries.findLast(
    (entry): entry is Question | Answer =>
      entry._tag === "ProbeAnswer" || entry._tag === "ProbeQuestion",
  );
  return last?._tag === "ProbeQuestion" ? last : null;
};
