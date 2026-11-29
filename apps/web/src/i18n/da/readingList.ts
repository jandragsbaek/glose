import type { Messages } from "../en.ts";
import { count, numbers } from "./format.ts";

const minutes = (n: number) => `${numbers.format(n)} min.`;

export const readingListMessages: Pick<Messages, "readingList"> = {
  readingList: {
    startedFrom: "Startet fra",
    researchTopic: "Undersøg et emne",
    listsTitle: "Læselister",
    listsEmpty:
      "Nysgerrig på noget? Stil et spørgsmål, så finder AI'en nogle få websider at læse, i en god rækkefølge. Du læser dem her, laver noter og skriver om det.",
    listsMeta: (n: number) => count(n, "liste", "lister"),
    listLine: (pages: number, read: number) =>
      pages === 0
        ? "Ingen sider beholdt endnu"
        : `${count(pages, "side", "sider")} · ${numbers.format(read)} læst`,
    continue: "Fortsæt",
    newTitle: "Undersøg et emne",
    newSub: "Stil et spørgsmål. AI'en finder nogle få sider at læse, i en god rækkefølge.",
    askTitle: "Dit spørgsmål",
    questionLabel: "Hvad vil du finde ud af?",
    questionHint:
      "Spørg med dine egne ord. For eksempel: Hvad beskytter TLS, når jeg besøger en hjemmeside?",
    knownLabel: "Hvad ved du allerede?",
    optional: "(valgfrit)",
    knownHint: "AI'en bruger det til at springe over det, du allerede ved.",
    find: "Find sider",
    cancel: "Annullér",
    needsQuestion: "Skriv dit spørgsmål først.",
    createFailed: "Glose kunne ikke starte læselisten. Prøv igen.",
    needsChatGpt: "At finde sider kræver ChatGPT",
    needsChatGptBody:
      "Forbind din ChatGPT-plan under Indstillinger. Glose gemmer dit spørgsmål, og du kan bede AI'en finde sider, når du har forbundet.",
    sub: (pages: number, total: number, read: number) =>
      pages === 0
        ? "Læseliste · ingen sider endnu"
        : `Læseliste · ${count(pages, "side", "sider")} · cirka ${minutes(total)} · ${minutes(read)} læst`,
    findMore: "Find flere sider",
    findMoreFailed: "Glose kunne ikke bede om flere sider. Prøv igen.",
    route: "Din rute",
    routeMeta: "Læs i den rækkefølge, du vil; skriv, når du er klar",
    places: { start: "Start her", core: "Derefter", deeper: "Dybere" },
    writePlace: "Skriv",
    minutes,
    read: "Læst",
    notes: (n: number) => count(n, "note", "noter"),
    readWithNotes: (n: number) => (n === 0 ? "Læst" : `Læst · ${count(n, "note", "noter")}`),
    next: (paragraph: number) => `læs videre fra ¶ ${numbers.format(paragraph)}`,
    nextLabel: "Næste:",
    nextStart: "begynd fra toppen",
    goOn: "Læs videre",
    startReading: "Begynd at læse",
    open: "Læs",
    writeTitle: "Skriv om det",
    writeBody:
      "Start et blogindlæg ud fra dit spørgsmål. Dine noter fra læsningen ligger i grafen, klar til at blive henvist til.",
    startWriting: "Begynd at skrive",
    writingFailed: "Glose kunne ikke starte blogindlægget. Prøv igen.",
    emptyRoute:
      "Ingen sider på din rute endnu. Behold en side, som AI'en fandt, så får den sin plads her.",
    found: "Fundet af AI'en",
    foundMeta: (n: number) => (n === 0 ? "Ingen venter" : `${numbers.format(n)} at se på`),
    foundHint: "Behold en side for at sætte den på din rute, på sin plads.",
    wouldGo: "Ville komme:",
    noneWaiting: "Ingen sider venter. Find flere sider for at lede efter andre.",
    checked: "Hvert citat står ord for ord på sin side.",
    dropped: (n: number) => `${count(n, "side", "sider")} fravalgt`,
    keepFailed: "Glose kunne ikke beholde siden. Prøv igen.",
    pageGone: "Glose kan ikke længere læse siden, så den kan ikke beholdes.",
    loadFailed: "Glose kunne ikke åbne læselisten.",
    notFound: "Læselisten findes ikke i dit arkiv.",
    back: "Tilbage til I dag",
  },
};
