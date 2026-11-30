import {
  type Confidence,
  judgmentsOf,
  type Language,
  type ProbeChoice,
  probeFindings,
  type ReasoningVerdict,
  type ResultVerdict,
  type SessionEntry,
  type Source,
  type TopicState,
} from "@glose/contracts";
import * as Yaml from "yaml";

export const PROBES_FOLDER = "Probes";

const LABELS = {
  en: {
    title: (title: string) => `Probe: ${title}`,
    question: "Q",
    again: (number: number) => `Q${number} again`,
    reasoning: "Your Reasoning",
    answer: "Your answer",
    teachMe: "You asked to be taught.",
    choice: "Your choice",
    rightOption: "right",
    tests: "tests",
    sure: "How sure",
    confidence: { sure: "Sure", unsure: "Not sure", guess: "Guessing" } satisfies Record<
      Confidence,
      string
    >,
    hint: "Hint",
    you: "You",
    plan: "Topics planned",
    judged: "Judged",
    judgedAgain: "Judged again",
    reasoningVerdicts: {
      sound: "Reasoning sound",
      "partly-sound": "Reasoning partly sound",
      flawed: "Reasoning flawed",
      none: "No Reasoning given",
    } satisfies Record<ReasoningVerdict, string>,
    resultVerdicts: {
      right: "Result right",
      "partly-right": "Result partly right",
      wrong: "Result wrong",
    } satisfies Record<ResultVerdict, string>,
    taught: "Taught",
    intro: "Before the question",
    checkCopy: "From the AI's knowledge of the book, not your copy. Check it there.",
    fromText: (paragraph: number) => `From the text, ¶ ${paragraph}.`,
    focus: (paragraph: number) => `Went deeper on ¶ ${paragraph} while reading:`,
    found: "What the Probe found",
    states: {
      asking: "Asked",
      known: "Known",
      "known-after-teaching": "Known after help",
      taught: "Taught, not confirmed yet",
      gap: "Still open",
      unconfirmed: "Right, not confirmed yet",
      "not-asked": "Not asked",
    } satisfies Record<TopicState, string>,
  },
  da: {
    title: (title: string) => `Sondering: ${title}`,
    question: "S",
    again: (number: number) => `S${number} igen`,
    reasoning: "Dit ræsonnement",
    answer: "Dit svar",
    teachMe: "Du bad om at blive undervist.",
    choice: "Dit valg",
    rightOption: "rigtigt",
    tests: "tester",
    sure: "Hvor sikker",
    confidence: { sure: "Sikker", unsure: "Ikke sikker", guess: "Gætter" },
    hint: "Hint",
    you: "Dig",
    plan: "Planlagte emner",
    judged: "Vurderet",
    judgedAgain: "Vurderet igen",
    reasoningVerdicts: {
      sound: "Ræsonnement holdbart",
      "partly-sound": "Ræsonnement delvis holdbart",
      flawed: "Ræsonnement fejlbehæftet",
      none: "Intet ræsonnement givet",
    },
    resultVerdicts: {
      right: "Resultat rigtigt",
      "partly-right": "Resultat delvis rigtigt",
      wrong: "Resultat forkert",
    },
    taught: "Undervist",
    intro: "Før spørgsmålet",
    checkCopy: "Fra AI'ens viden om bogen, ikke dit eksemplar. Tjek det dér.",
    fromText: (paragraph: number) => `Fra teksten, ¶ ${paragraph}.`,
    focus: (paragraph: number) => `Gik i dybden med ¶ ${paragraph} under læsningen:`,
    found: "Hvad sonderingen fandt",
    states: {
      asking: "Spurgt",
      known: "Kendt",
      "known-after-teaching": "Kendt efter hjælp",
      taught: "Undervist, ikke bekræftet endnu",
      gap: "Stadig åben",
      unconfirmed: "Rigtigt, ikke bekræftet endnu",
      "not-asked": "Ikke spurgt",
    },
  },
} satisfies Record<Language, unknown>;

const twoDigits = (value: number) => String(value).padStart(2, "0");
const localDate = (time: number) => {
  const date = new Date(time);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
};

const callout = (head: string, text: string) =>
  [head, ...text.split(/\r?\n/u).map((line) => (line.trim() === "" ? ">" : `> ${line}`))].join(
    "\n",
  );

type Labels = (typeof LABELS)[Language];
type EntryOf<Tag extends SessionEntry["_tag"]> = Extract<SessionEntry, { _tag: Tag }>;

const optionKey = (labels: Labels, choice: ProbeChoice, index: number) => {
  if (choice.right?.includes(index) === true) return ` *(${labels.rightOption})*`;
  const tests = choice.tests?.[index];
  if (tests === undefined || tests === null || tests === "") return "";
  return ` *(${labels.tests}: ${tests})*`;
};

const questionBlocks = (labels: Labels, entry: EntryOf<"ProbeQuestion">) => {
  const blocks = [
    `## ${labels.question}${entry.number} · ${entry.topic}${entry.paragraph === undefined ? "" : ` · ¶ ${entry.paragraph}`}${entry.again === null ? "" : ` (${labels.again(entry.again)})`}`,
    entry.text,
  ];
  const { choice } = entry;
  if (choice !== undefined) {
    blocks.push(
      choice.options
        .map(
          (option, index) =>
            `${String.fromCodePoint(65 + Math.trunc(index))}. ${option}${optionKey(labels, choice, index)}`,
        )
        .join("\n"),
    );
  }
  return blocks;
};

const letterOf = (index: number): ReadonlyArray<string> => {
  const offset = Math.trunc(index);
  return offset >= 0 && offset < 26 ? [String.fromCodePoint(65 + offset)] : [];
};

const answerBlocks = (labels: Labels, entry: EntryOf<"ProbeAnswer">) => {
  const blocks: Array<string> = [];
  if (entry.teachMe) blocks.push(`*${labels.teachMe}*`);
  if (entry.reasoning !== "") blocks.push(`**${labels.reasoning}:** ${entry.reasoning}`);
  if (entry.answer !== "") blocks.push(`**${labels.answer}:** ${entry.answer}`);
  const letters = (entry.choice ?? []).flatMap(letterOf);
  if (letters.length > 0) blocks.push(`**${labels.choice}:** ${letters.join(", ")}`);
  if (entry.confidence !== undefined) {
    blocks.push(`**${labels.sure}:** ${labels.confidence[entry.confidence]}`);
  }
  return blocks;
};

const judgmentBlock = (
  labels: Labels,
  entry: EntryOf<"ProbeJudgment">,
  entries: ReadonlyArray<SessionEntry>,
) =>
  callout(
    `> [!ai] ${judgmentsOf(entries, entry.question)[0] === entry ? labels.judged : `${labels.judgedAgain} · ${labels.question}${entry.question}`}`,
    [
      `${labels.reasoningVerdicts[entry.reasoning]}. ${entry.reasoningWhy}`,
      "",
      `${labels.resultVerdicts[entry.result]}. ${entry.resultWhy}`,
    ].join("\n"),
  );

const taughtBlock = (labels: Labels, entry: EntryOf<"ProbeTaught">) =>
  callout(
    `> [!ai] ${entry.kind === "gap" ? labels.taught : labels.intro} · ${entry.topic}`,
    `${entry.text}\n\n*${entry.paragraph === undefined ? labels.checkCopy : labels.fromText(entry.paragraph)}*`,
  );

const entryBlocks = (
  labels: Labels,
  entry: SessionEntry,
  entries: ReadonlyArray<SessionEntry>,
): ReadonlyArray<string> => {
  if (entry._tag === "ProbeQuestion") return questionBlocks(labels, entry);
  if (entry._tag === "ProbeAnswer") return answerBlocks(labels, entry);
  if (entry._tag === "ProbeHint") return [callout(`> [!ai] ${labels.hint}`, entry.text)];
  if (entry._tag === "UserMessage") {
    return [
      `**${entry.question === undefined ? labels.you : `${labels.you} · ${labels.question}${entry.question}`}:** ${entry.text}`,
    ];
  }
  if (entry._tag === "AiMessage") {
    return entry.text.trim() === "" ? [] : [callout("> [!ai] AI", entry.text)];
  }
  if (entry._tag === "ProbePlan") return [`*${labels.plan}: ${entry.topics.join(" · ")}*`];
  if (entry._tag === "ProbeJudgment") return [judgmentBlock(labels, entry, entries)];
  if (entry._tag === "ProbeTaught") return [taughtBlock(labels, entry)];
  if (entry._tag === "ProbeFocus") return [`*${labels.focus(entry.paragraph)}*`, `> ${entry.text}`];
  return [];
};

export const renderRecord = (input: {
  readonly source: Pick<Source, "id" | "title">;
  readonly entries: ReadonlyArray<SessionEntry>;
  readonly created: number;
  readonly language: Language;
}): string => {
  const labels = LABELS[input.language];
  const finished = input.entries.find((entry) => entry._tag === "ProbeFinished");
  const frontmatter = {
    glose: "probe",
    source: `[[${input.source.id}]]`,
    started: localDate(input.created),
    ...(finished?._tag === "ProbeFinished" ? { finished: localDate(finished.at) } : {}),
    ai: true,
  };
  const blocks: Array<string> = [
    `# ${labels.title(input.source.title)}`,
    ...input.entries.flatMap((entry) => entryBlocks(labels, entry, input.entries)),
  ];
  const findings = probeFindings(input.entries);
  if (findings.length > 0) {
    blocks.push(
      `## ${labels.found}`,
      findings.map((finding) => `- ${finding.topic}: ${labels.states[finding.state]}`).join("\n"),
    );
  }
  return `---\n${Yaml.stringify(frontmatter)}---\n\n${blocks.join("\n\n")}\n`;
};
