import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

type Weighted<T> = ReadonlyArray<readonly [T, number]>;

interface SampleWords {
  readonly topics: ReadonlyArray<{ readonly topic: string; readonly nouns: ReadonlyArray<string> }>;
  readonly predicates: ReadonlyArray<string>;
  readonly openings: ReadonlyArray<string>;
  readonly middles: ReadonlyArray<string>;
  readonly fillers: ReadonlyArray<string>;
  readonly "book-titles": ReadonlyArray<string>;
  readonly families: ReadonlyArray<string>;
  readonly givens: ReadonlyArray<string>;
  readonly publishers: ReadonlyArray<string>;
  readonly "reading-steps": Weighted<string>;
  readonly growths: Weighted<string>;
  readonly "link-counts": Weighted<number>;
}

const isList = (value: unknown): value is ReadonlyArray<unknown> => Array.isArray(value);

const isStrings = (value: unknown): value is ReadonlyArray<string> =>
  isList(value) && value.every((item) => typeof item === "string");

const isWeighted = <T>(
  value: unknown,
  isItem: (item: unknown) => item is T,
): value is Weighted<T> =>
  isList(value) &&
  value.every(
    (pair) => isList(pair) && pair.length === 2 && isItem(pair[0]) && typeof pair[1] === "number",
  );

const isTopic = (value: unknown): value is SampleWords["topics"][number] =>
  typeof value === "object" &&
  value !== null &&
  "topic" in value &&
  typeof value.topic === "string" &&
  "nouns" in value &&
  isStrings(value.nouns);

const STRING_LISTS = [
  "predicates",
  "openings",
  "middles",
  "fillers",
  "book-titles",
  "families",
  "givens",
  "publishers",
] as const;

const isSampleWords = (value: unknown): value is SampleWords => {
  if (typeof value !== "object" || value === null) return false;
  const field = (key: keyof SampleWords): unknown => Reflect.get(value, key);
  const topics = field("topics");
  return (
    isList(topics) &&
    topics.every(isTopic) &&
    STRING_LISTS.every((key) => isStrings(field(key))) &&
    isWeighted(field("reading-steps"), (item) => typeof item === "string") &&
    isWeighted(field("growths"), (item) => typeof item === "string") &&
    isWeighted(field("link-counts"), (item) => typeof item === "number")
  );
};

const readSampleWords = (): SampleWords => {
  const words: unknown = JSON.parse(
    NodeFS.readFileSync(NodePath.join(import.meta.dirname, "sample-words.json"), "utf8"),
  );
  if (!isSampleWords(words)) throw new Error("sample-words.json does not hold the sample words");
  return words;
};

const WORDS = readSampleWords();
const TOPICS = WORDS.topics;
const PREDICATES = WORDS.predicates;
const OPENINGS = WORDS.openings;
const MIDDLES = WORDS.middles;
const FILLERS = WORDS.fillers;
const BOOK_TITLES = WORDS["book-titles"];
const FAMILIES = WORDS.families;
const GIVENS = WORDS.givens;
const PUBLISHERS = WORDS.publishers;
const READING_STEPS = WORDS["reading-steps"];
const GROWTHS = WORDS.growths;
const LINK_COUNTS = WORDS["link-counts"];

interface Author {
  readonly family: string;
  readonly given: string;
  readonly name: string;
  readonly sources: SampleSource[];
}

interface SampleSource {
  readonly name: string;
  readonly title: string;
  readonly topic: number;
  readonly author: Author;
  readonly year: number;
  readonly notes: SampleNote[];
  readonly step: string;
}

interface SampleNote {
  readonly name: string;
  readonly source: SampleSource;
  readonly a: string;
  readonly b: string;
  readonly predicate: string;
  readonly links: SampleNote[];
}

interface Pools {
  readonly local: SampleNote[];
  readonly nearby: SampleNote[];
  readonly everywhere: SampleNote[];
}

/* oxlint-disable eslint/no-bitwise, unicorn/prefer-math-trunc -- mulberry32 mixes bits and wraps with `| 0` (Math.trunc does not wrap), so one seed always makes the same Vault */
const mulberry32 = (start: number) => {
  let seed = start;
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
/* oxlint-enable eslint/no-bitwise */

const topicAt = (index: number) => {
  const topic = TOPICS[index];
  if (topic === undefined) throw new RangeError(`No sample topic ${index}`);
  return topic;
};

const isPlural = (noun: string) => {
  const head =
    noun
      .split(/ (?:of|in|for) /u)[0]
      ?.split(" ")
      .pop() ?? "";
  return /[^su]s$/u.test(head);
};
const agree = (noun: string, predicate: string) => {
  if (!isPlural(noun)) return predicate;
  const [verb = "", ...rest] = predicate.split(" ");
  return [verb === "is" ? "are" : verb.slice(0, -1), ...rest].join(" ");
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const titleCase = (text: string) => text.split(" ").map(capital).join(" ");
const fill = (template: string, words: Readonly<Record<string, string>>) =>
  template.replaceAll(/\{(\w+)\}/gu, (_, key: string) => {
    const exact = words[key];
    return exact ?? capital(words[key.toLowerCase()] ?? "");
  });

export const countOption = <T extends number | null>(
  args: ReadonlyArray<string>,
  flag: string,
  fallback: T,
): number | T => {
  const at = args.indexOf(flag);
  if (at < 0) return fallback;
  const count = Number(args[at + 1]);
  if (!Number.isSafeInteger(count) || count < 1) {
    console.error(`${flag} needs a whole number above 0, not "${args[at + 1] ?? ""}"`);
    process.exit(1);
  }
  return count;
};

const generator = (folder: string, seed: number) => {
  const random = mulberry32(seed);
  const pick = <T>(list: ReadonlyArray<T>): T => {
    const item = list[Math.floor(random() * list.length)];
    if (item === undefined) throw new RangeError("Cannot pick from an empty list");
    return item;
  };
  const weighted = <T>(pairs: Weighted<T>): T => {
    let roll = random() * pairs.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [value, weight] of pairs) {
      roll -= weight;
      if (roll < 0) return value;
    }
    const last = pairs.at(-1);
    if (last === undefined) throw new RangeError("Cannot pick from an empty list");
    return last[0];
  };
  const day = () => {
    const start = Date.UTC(2024, 0, 1);
    const end = Date.UTC(2026, 10, 20);
    return new Date(start + random() * (end - start)).toISOString().slice(0, 10);
  };
  NodeFS.mkdirSync(folder, { recursive: true });
  const taken = new Set(
    NodeFS.readdirSync(folder)
      .filter((entry) => entry.endsWith(".md"))
      .map((entry) => entry.slice(0, -3).toLowerCase()),
  );
  const claim = (name: string) => {
    if (taken.has(name.toLowerCase())) return false;
    taken.add(name.toLowerCase());
    return true;
  };
  const write = (name: string, text: string) =>
    NodeFS.writeFileSync(NodePath.join(folder, `${name}.md`), text);
  return { random, pick, weighted, day, claim, write };
};

type Generator = ReturnType<typeof generator>;

const makeAuthors = ({ pick }: Generator, count: number) => {
  const authors: Author[] = [];
  for (let made = 0, tries = 0; made < count && tries < count * 20; tries++) {
    const family = pick(FAMILIES);
    const given = pick(GIVENS);
    const name = `${given} ${family}`;
    if (authors.some((author) => author.name === name)) continue;
    authors.push({ family, given, name, sources: [] });
    made++;
  }
  return authors;
};

const makeSources = (gen: Generator, authors: ReadonlyArray<Author>, count: number) => {
  const { random, pick, weighted, claim } = gen;
  const sources: SampleSource[] = [];
  for (let tries = 0; sources.length < count && tries < count * 50; tries++) {
    const topic = Math.floor(random() * TOPICS.length);
    const { nouns } = topicAt(topic);
    const x = titleCase(pick(nouns));
    const y = titleCase(pick(nouns));
    if (x === y) continue;
    const title = fill(pick(BOOK_TITLES), { X: x, Y: y });
    const author = pick(authors);
    const year = 1950 + Math.floor(random() * 76);
    const name = `${author.family} ${year} ${title}`;
    if (!claim(name)) continue;
    const source = { name, title, topic, author, year, notes: [], step: weighted(READING_STEPS) };
    author.sources.push(source);
    sources.push(source);
  }
  return sources;
};

const poolFor = (roll: number, { local, nearby, everywhere }: Pools) => {
  if (roll < 0.5) return local;
  return roll < 0.85 ? nearby : everywhere;
};

const linkNote = (gen: Generator, note: SampleNote, pools: Pools) => {
  const { random, pick, weighted } = gen;
  const wanted = weighted(LINK_COUNTS);
  for (let guard = 0, n = 0; n < wanted && guard < wanted * 6; guard++) {
    const pool = poolFor(random(), pools);
    if (pool.length === 0) continue;
    const target = pick(pool);
    if (note.links.includes(target)) continue;
    note.links.push(target);
    pools.nearby.push(target);
    pools.everywhere.push(target);
    n++;
  }
};

const makeNotes = (gen: Generator, sources: ReadonlyArray<SampleSource>, count: number) => {
  const { pick, claim } = gen;
  const notes: SampleNote[] = [];
  const byTopic = TOPICS.map((): SampleNote[] => []);
  const everywhere: SampleNote[] = [];
  for (let tries = 0; notes.length < count && tries < count * 50; tries++) {
    const source = pick(sources);
    const { nouns } = topicAt(source.topic);
    const a = pick(nouns);
    const b = pick(nouns);
    if (a === b) continue;
    const predicate = agree(a, pick(PREDICATES));
    const title = capital(`${a} ${predicate} ${b}`);
    if (!claim(title)) continue;
    const note: SampleNote = { name: title, source, a, b, predicate, links: [] };
    const nearby = byTopic[source.topic] ?? [];
    linkNote(gen, note, { local: source.notes, nearby, everywhere });
    notes.push(note);
    source.notes.push(note);
    nearby.push(note);
    everywhere.push(note);
  }
  return notes;
};

const yamlText = (value: string) => (/^[\w .,-]+$/u.test(value) ? value : JSON.stringify(value));

const noteParagraphs = (gen: Generator, note: SampleNote, words: () => Record<string, string>) => {
  const { random, pick } = gen;
  const opening = fill(pick(OPENINGS), words());
  const first = [opening, fill(pick(FILLERS), words())];
  const paragraphs = [first];
  let current = first;
  for (const target of note.links) {
    if (current.length >= 3) {
      current = [];
      paragraphs.push(current);
    }
    current.push(fill(pick(MIDDLES), { ...words(), link: `[[${target.name}]]` }));
    if (random() < 0.5) current.push(fill(pick(FILLERS), words()));
  }
  return { opening, paragraphs };
};

const writeNote = (gen: Generator, note: SampleNote) => {
  const { random, pick, weighted, day, write } = gen;
  const { nouns } = topicAt(note.source.topic);
  const words = () => ({
    a: note.a,
    b: note.b,
    p: note.predicate,
    c: pick(nouns),
    d: pick(nouns),
  });
  const { opening, paragraphs } = noteParagraphs(gen, note, words);
  const growth = weighted(GROWTHS);
  const ai = random() < 0.05;
  const front = [
    "glose: note",
    `source: "[[${note.source.name}]]"`,
    ...(random() < 0.4 ? [`page: ${1 + Math.floor(random() * 320)}`] : []),
    ...(growth === "seed" ? [] : [`growth: ${growth}`]),
    `created: ${day()}`,
    ...(random() < 0.1 ? [`tended: ${day()}`] : []),
    ...(ai ? ["ai: true"] : []),
  ];
  const body = paragraphs.map((sentences) => sentences.join(" ")).join("\n\n");
  write(
    note.name,
    `---\n${front.join("\n")}\n---\n\n${ai ? `> [!ai]\n> ${opening}\n\n` : ""}${body}\n`,
  );
};

const writeSource = ({ random, pick, day, write }: Generator, source: SampleSource) => {
  const { topic } = topicAt(source.topic);
  const shown = source.notes.slice(0, 2 + Math.floor(random() * 3));
  const lines = [
    `Generated sample Source on ${topic}, for performance tests. ${source.author.name} writes plainly and at length.`,
    ...shown.map((note) =>
      fill(pick(MIDDLES), { a: note.a, b: note.b, c: topic, link: `[[${note.name}]]` }),
    ),
  ];
  const front = [
    "glose: source",
    `author-family: ${source.author.family}`,
    `author-given: ${source.author.given}`,
    `title: ${yamlText(source.title)}`,
    `first-published: ${source.year}`,
    `publisher: ${pick(PUBLISHERS)}`,
    `reading-step: ${source.step}`,
    `added: ${day()}`,
  ];
  write(source.name, `---\n${front.join("\n")}\n---\n\n${lines.join("\n\n")}\n`);
};

const writePerson = ({ random, pick, day, write }: Generator, person: Author) => {
  const notesOf = person.sources.flatMap((source) => source.notes);
  const shown = Array.from({ length: Math.min(3, notesOf.length) }, () => pick(notesOf));
  const linked = [...new Set(shown)].map((note) => `[[${note.name}]]`);
  const front = [
    "glose: person",
    `family: ${person.family}`,
    `given: ${person.given}`,
    `born: ${1900 + Math.floor(random() * 90)}`,
    `created: ${day()}`,
  ];
  const topic = topicAt(person.sources[0]?.topic ?? 0).topic;
  const text = `Generated sample Person for performance tests. ${person.given} writes about ${topic}.${
    linked.length === 0 ? "" : ` The Notes I return to: ${linked.join(", ")}.`
  }`;
  write(person.name, `---\n${front.join("\n")}\n---\n\n${text}\n`);
};

const writePassages = (
  { random, pick, day }: Generator,
  passageFolder: string,
  source: SampleSource,
) => {
  const { nouns } = topicAt(source.topic);
  const count = Math.floor(random() * 10);
  let written = 0;
  for (let n = 0; n < count; n++) {
    const page = 1 + Math.floor(random() * 320);
    const words = fill(pick(FILLERS), { a: pick(nouns), c: pick(nouns), d: pick(nouns) });
    const name = `${source.name} p. ${page} ${words.split(" ").slice(0, 6).join(" ").replaceAll(/[.,:]/gu, "")}`;
    const file = NodePath.join(passageFolder, `${name}.md`);
    if (NodeFS.existsSync(file)) continue;
    const mine =
      random() < 0.4
        ? `\n${fill(pick(FILLERS), { a: pick(nouns), c: pick(nouns), d: pick(nouns) })}\n`
        : "";
    NodeFS.writeFileSync(
      file,
      `---\nglose: passage\nsource: "[[${source.name}]]"\npage: ${page}\ncreated: ${day()}\n---\n\n> ${words}\n${mine}`,
    );
    written++;
  }
  return written;
};

const PERSON_SHARE = 0.6;

export const generateVault = (folder: string, { nodes = 10_000, seed = 1 } = {}) => {
  const gen = generator(folder, seed);
  const sourceCount = Math.max(1, Math.round(nodes * 0.04));
  const authors = makeAuthors(gen, Math.max(1, Math.round(sourceCount / 2)));
  const sources = makeSources(gen, authors, sourceCount);
  const people = authors
    .filter((author) => author.sources.length > 0 && gen.random() < PERSON_SHARE)
    .slice(0, Math.max(0, nodes - sources.length))
    .filter((person) => gen.claim(person.name));
  const notes = makeNotes(gen, sources, Math.max(0, nodes - sources.length - people.length));
  for (const note of notes) writeNote(gen, note);
  for (const source of sources) writeSource(gen, source);
  for (const person of people) writePerson(gen, person);
  const passageFolder = NodePath.join(folder, "Passages");
  NodeFS.mkdirSync(passageFolder, { recursive: true });
  const passages = sources
    .filter((source) => source.step !== "read")
    .reduce((sum, source) => sum + writePassages(gen, passageFolder, source), 0);
  const links = notes.reduce((sum, note) => sum + note.links.length + 1, 0);
  return { sources: sources.length, notes: notes.length, people: people.length, passages, links };
};

const entry = process.argv[1];
const isMain = entry !== undefined && NodeURL.pathToFileURL(entry).href === import.meta.url;
if (isMain) {
  const args = process.argv.slice(2);
  const folder = args.find(
    (arg, at) => !arg.startsWith("--") && args[at - 1]?.startsWith("--") !== true,
  );
  if (folder === undefined) {
    console.error("Usage: node scripts/generate-vault.ts <folder> [--nodes 10000] [--seed 1]");
    process.exit(1);
  }
  const started = performance.now();
  const made = generateVault(NodePath.resolve(folder), {
    nodes: countOption(args, "--nodes", 10_000),
    seed: countOption(args, "--seed", 1),
  });
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(
    `${made.sources} Sources, ${made.notes} Notes, ${made.people} People, ${made.passages} Passages, about ${made.links} Links (${seconds} s)`,
  );
}
