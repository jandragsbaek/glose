import type { ReadingPlace } from "@glose/contracts";

import { count, numbers } from "./format.ts";

const minutes = (n: number) => `${numbers.format(n)} min`;

export const readingListMessages = {
  readingList: {
    startedFrom: "Started from",
    researchTopic: "Research a topic",
    listsTitle: "Reading lists",
    listsEmpty:
      "Curious about something? Ask a question, and the AI finds a few web pages to read, in order. You read them here, make Notes, and write about it.",
    listsMeta: (n: number) => count(n, "list", "lists"),
    listLine: (pages: number, read: number) =>
      pages === 0
        ? "No pages kept yet"
        : `${count(pages, "page", "pages")} · ${numbers.format(read)} read`,
    continue: "Continue",
    newTitle: "Research a topic",
    newSub: "Ask a question. The AI finds a few pages to read, in order.",
    askTitle: "Your question",
    questionLabel: "What do you want to find out?",
    questionHint:
      "Ask it in your own words, as a question. For example: What does TLS protect when I visit a website?",
    knownLabel: "What do you already know?",
    optional: "(optional)",
    knownHint: "The AI uses this to skip what you know already.",
    find: "Find pages",
    cancel: "Cancel",
    needsQuestion: "Write your question first.",
    createFailed: "Glose could not start the Reading list. Try again.",
    needsChatGpt: "Finding pages needs ChatGPT",
    needsChatGptBody:
      "Connect your ChatGPT plan in Settings. Glose keeps your question, and you can ask the AI to find pages once you have connected.",
    sub: (pages: number, total: number, read: number) =>
      pages === 0
        ? "Reading list · no pages yet"
        : `Reading list · ${count(pages, "page", "pages")} · about ${minutes(total)} · ${minutes(read)} read`,
    findMore: "Find more pages",
    findMoreFailed: "Glose could not ask for more pages. Try again.",
    route: "Your route",
    routeMeta: "Read in any order; write when you are ready",
    places: {
      start: "Start here",
      core: "Then",
      deeper: "Deeper",
    } satisfies Record<ReadingPlace, string>,
    writePlace: "Write",
    minutes,
    read: "Read",
    notes: (n: number) => count(n, "Note", "Notes"),
    readWithNotes: (n: number) => (n === 0 ? "Read" : `Read · ${count(n, "Note", "Notes")}`),
    next: (paragraph: number) => `read on from ¶ ${numbers.format(paragraph)}`,
    nextLabel: "Next:",
    nextStart: "start at the top",
    goOn: "Go on reading",
    startReading: "Start reading",
    open: "Read",
    writeTitle: "Write about it",
    writeBody:
      "Start a Blog post from your question. Your Notes from the reading are in the Graph, ready to cite.",
    startWriting: "Start writing",
    writingFailed: "Glose could not start the Blog post. Try again.",
    emptyRoute:
      "No pages on your route yet. Keep a page the AI found, and it takes its place here.",
    found: "Found by the AI",
    foundMeta: (n: number) => (n === 0 ? "None waiting" : `${numbers.format(n)} to look at`),
    foundHint: "Keep a page to put it on your route in its place.",
    wouldGo: "Would go:",
    noneWaiting: "No pages wait. Find more pages to look for others.",
    checked: "Each quote is word for word on its page.",
    dropped: (n: number) => `${count(n, "page", "pages")} dropped`,
    keepFailed: "Glose could not keep this page. Try again.",
    pageGone: "Glose cannot read this page any more, so it cannot keep it.",
    loadFailed: "Glose could not open this Reading list.",
    notFound: "This Reading list is not in your Vault.",
    back: "Back to Today",
  },
};
