import { isPageNumber, isTimestamp, type ReadingStep } from "@glose/contracts";
import type { MissingDetail } from "../../domain/source.ts";
import { numbers, count, list, monthYear } from "./format.ts";

export const sourceMessages = {
  source: {
    firstPublished: (year: number) => `first published ${year}`,
    callNumberLabel: (callNumber: string) => `Call number ${callNumber}`,
    page: (page: string, video = false) =>
      page.startsWith("¶") || (video && isTimestamp(page)) || !isPageNumber(page)
        ? page
        : `p. ${page}`,
    missingTitle: "Missing for a correct Citation",
    missing: {
      firstPublished: "The year of first publication",
      publisher: "The publisher",
      container: "Where it appeared: the journal, website or course",
      channel: "Where it appeared: the channel or event",
    },
    missingInline: {
      firstPublished: "the year of first publication",
      publisher: "the publisher",
      container: "where it appeared",
      channel: "the channel or event",
    },
    missingLine: (missing: ReadonlyArray<string>) =>
      `Missing for a correct Citation: ${list.format(missing)}.`,
    howToFix: "How to add it",
    missingHowTo:
      "Add it to the Source's Markdown file in the Vault. Editing it in Glose comes in a later version.",
    details: "Bibliographic data",
    fields: {
      author: "Author",
      title: "Title",
      firstPublished: "First published",
      edition: "Edition",
      editionYear: "Edition year",
      publisher: "Publisher",
      translator: "Translator",
      speaker: "Speaker",
      channel: "Channel or event",
      address: "Address",
      file: "File",
    },
    fileName: (id: string) => `${id}.md`,
  },
  sources: {
    title: "Sources",
    counts: (all: number, inProgress: number) =>
      inProgress === 0
        ? count(all, "Source", "Sources")
        : `${count(all, "Source", "Sources")} · ${numbers.format(inProgress)} in progress`,
    desk: "On the desk",
    deskCount: (n: number) => `${numbers.format(n)} in progress`,
    deskEmpty: "Nothing on the desk: every Source is read. Add the next one when you start it.",
    state: (step: Exclude<ReadingStep, "done">, words: number, notes: number) =>
      ({
        "free-text": `Free text · ${count(words, "word", "words")}`,
        read: "Reading",
        passages: `Passages · ${count(notes, "Note", "Notes")} written`,
        extraction: `Extraction · ${count(notes, "Note", "Notes")} written`,
        probe: `Probe · ${count(notes, "Note", "Notes")}`,
      })[step],
    register: "The register",
    find: "Find a Source",
    findPlaceholder: "Title, author or call number",
    order: "Order",
    orders: {
      added: "Added",
      call: "Call number",
      author: "Author",
    },
    kind: "Kind",
    anyKind: "Any kind",
    reading: "Reading",
    readingFilters: {
      all: "Any Reading step",
      "in-progress": "In progress",
      done: "Read",
    },
    citation: "Citation",
    citationFilters: {
      all: "Any Citation data",
      ready: "Ready to cite",
      missing: "Missing data",
    },
    hint: "Choose a count under Links to light up those Sources.",
    hintSelected: (title: string, n: number) =>
      n === 0
        ? `${title} shares no Links with other Sources.`
        : `${count(n, "Source shares", "Sources share")} Links with ${title}.`,
    clearSelection: "Clear",
    columns: {
      call: "Call number",
      title: "Title",
      kind: "Kind",
      reading: "Reading",
      notes: "Notes",
      located: "With a Location",
      links: "Links to other Sources",
      citation: "Citation",
    },
    monthGroup: (year: number, month: number, n: number) =>
      `${monthYear.format(new Date(year, month))} · ${numbers.format(n)} added`,
    letterGroup: (letter: string, n: number) => `${letter} · ${count(n, "Source", "Sources")}`,
    steps: {
      "free-text": "In Free text",
      read: "Reading",
      passages: "In Passages",
      extraction: "In Extraction",
      probe: "In Probe",
      done: "Read",
    } satisfies Record<ReadingStep, string>,
    located: (located: number, notes: number) =>
      `${numbers.format(located)} of ${numbers.format(notes)}`,
    noNotes: "No Notes",
    linkedSources: (n: number) => count(n, "Source", "Sources"),
    standsAlone: "Stands alone",
    shared: (n: number) => `${numbers.format(n)} shared`,
    sharedWith: (n: number, title: string) => `${count(n, "Link", "Links")} shared with ${title}`,
    showLinks: (title: string) => `linked to ${title}`,
    ready: "Ready",
    missing: (missing: ReadonlyArray<MissingDetail>): string => {
      if (missing.length > 1) {
        return missing.includes("container") || missing.includes("channel")
          ? "No year or place"
          : "No year or publisher";
      }
      if (missing[0] === "firstPublished") return "No year";
      if (missing[0] === "container") return "No journal, site or course";
      if (missing[0] === "channel") return "No channel or event";
      return "No publisher";
    },
    matching: (shown: number, total: number) =>
      `${numbers.format(shown)} of ${count(total, "Source", "Sources")}`,
    nothingFound: "No Source matches.",
    clearFilters: "Clear search and filters",
  },
  addSource: {
    title: "Add Source",
    book: "The book",
    findHint:
      "Searches Open Library, an open book catalog. A result fills in the fields below; you can also type them yourself. An ISBN finds your exact edition.",
    showResults: (n: number) => `Show all ${count(n, "result", "results")}`,
    checkFields: "Some fields above need a value or a fix. The first one has the cursor.",
    searchLabel: "Title, author or ISBN",
    search: "Search",
    searching: "Searching Open Library",
    results: "Books in Open Library",
    noResults:
      "Open Library has no book that matches. Try other words, or fill in the form yourself.",
    unavailable:
      "Open Library did not answer. Check the internet connection, or fill in the form yourself.",
    resultEdition: (publisher: string | null, year: number | null) => {
      const parts = [publisher, year].filter((part) => part !== null);
      return parts.length === 0 ? "" : `Edition: ${parts.join(", ")}`;
    },
    partBreak: ". ",
    filled: "Filled in from Open Library. Check the marked fields against your copy.",
    emptied:
      "Open Library had no value for some fields an earlier book filled, so they are empty now.",
    keptTyped: "Fields you typed yourself are kept.",
    undoFill: "Undo",
    fromCatalog: "From Open Library",
    author: "Author",
    work: "Work",
    familyName: "Family name",
    givenName: "Given name",
    titleField: "Title",
    firstPublished: "First published",
    firstPublishedHint: "The year the work first came out, for example 1958.",
    edition: "Edition",
    editionHint: "As printed in your copy, for example 2nd.",
    editionYear: "Edition year",
    editionYearHint: "The year of the copy you read.",
    more: "Edition and translator",
    publisher: "Publisher",
    translator: "Translator",
    yearInvalid: "Write the year as digits, for example 1958.",
    submit: "Add Source",
    cancel: "Cancel",
    nameTaken: (fileName: string) =>
      `The Vault already has a file named "${fileName}". Change the title, or open the existing Source.`,
  },
  sourceMenu: {
    label: "More for this Source",
    startOver: "Start over…",
    delete: "Delete Source…",
  },
  startOver: {
    title: (title: string) => `Start ${title} over`,
    where: "Where are you with this book now?",
    lead: "Your reading starts again at the first step. The old Probe and Extraction are put out of sight.",
    setAside: "Put out of sight",
    setAsideHint: "Kept in the Vault: the Probe record moves to Probes/Set aside.",
    stays: "Stays",
    probe: (questions: number) => `The Probe (${count(questions, "question", "questions")})`,
    extraction: "Extraction and its core points",
    nothingSetAside: "Nothing yet.",
    freeText: (words: number) => `Free text (${count(words, "word", "words")})`,
    passages: (n: number) => count(n, "Passage", "Passages"),
    notes: (n: number) => count(n, "Note", "Notes"),
    nothingStays: "Nothing yet.",
    loading: "Looking at the Source",
    start: "Start over",
    startAt: (step: string) => `Start over: ${step}`,
    starting: "Starting over",
    cancel: "Cancel",
  },
  deleteSource: {
    title: (title: string) => `Delete ${title}?`,
    lead: "This removes the Source and what belongs only to it:",
    file: (fileName: string) => `The Source file, ${fileName}`,
    text: "Its text in Articles",
    video: "Its saved Lesson video",
    freeText: (words: number) => `Its Free text (${count(words, "word", "words")})`,
    passages: (n: number) => `Its ${count(n, "Passage", "Passages")}`,
    probe: (questions: number) =>
      `Its Probe (${count(questions, "question", "questions")}) and the record in Probes`,
    extraction: "Its Extraction",
    setAside: (n: number) =>
      `${count(n, "Probe or Extraction", "Probes and Extractions")} put out of sight by Start over`,
    linkedFrom: (n: number) =>
      `${count(n, "Note links", "Notes link")} to it. Those Links will point to nothing:`,
    versions: "An earlier Version keeps a copy.",
    inUseTitle: "Glose cannot delete this Source yet",
    inUse: "Other work rests on it. Delete or move that work first, or start the Source over.",
    notes: "Notes from this Source:",
    writing: "Writing projects that cite it:",
    startOverInstead: "Start over instead…",
    delete: "Delete Source",
    deleting: "Deleting",
    cancel: "Cancel",
    close: "Close",
  },
};
