import type { Messages } from "../en.ts";
import { clockTime } from "./format.ts";

export const websiteMessages: Pick<Messages, "website"> = {
  website: {
    onGitHub: "Websted på GitHub",
    folder: "Mappe på denne computer",
    name: "Websted",
    address: "Adresse",
    keptOn: "Ligger på",
    keptOnGitHub: (repository: string) => `GitHub · ${repository}`,
    hint: "Glose sender et blogindlæg til dette websted, når du udgiver. Webstedets design ligger på GitHub, ikke i Glose.",
    notChosenHint:
      "Udgiv til et websted på GitHub, der er sat op til Glose, eller skriv blogindlæg i en mappe med et websted på denne computer.",
    create: "Opret et websted…",
    useExisting: "Brug et websted, jeg har",
    createTitle: "Opret dit websted",
    createIntro:
      "Glose laver et websted til dine blogindlæg på GitHub, med et færdigt design. Log først ind på GitHub. Glose kan så nå alle dine repositorier og skriver kun i det nye websted.",
    nameLabel: "Webstedets navn",
    addressWillBe: (address: string) =>
      `Adresse: ${address}. Du kan bruge din egen adresse senere.`,
    designLabel: "Design",
    designs: {
      anbefaling: {
        name: "Anbefalingen",
        text: "En hvid side med din dom på et lille kort ved siden af titlen.",
      },
      klaedebind: {
        name: "Klædebind",
        text: "Bogklæde øverst med webstedets navn i guld og en centreret side.",
      },
      koptisk: {
        name: "Koptisk bind",
        text: "En side syet ind i en bog, med sømmen ned langs venstre kant.",
      },
    },
    publicNote:
      "Teksten på dit websted er offentlig på GitHub, ligesom på selve webstedet. Din Vault forbliver privat.",
    createButton: "Opret websted",
    creating: "Opretter…",
    creatingAt: (url: string) => `Dit websted: ${url.replace(/^https:\/\//u, "")}`,
    closeKeepGoing: "Luk, og fortsæt i baggrunden",
    createSteps: {
      copying: "Kopierer designet",
      "turning-on": "Tænder dit websted",
      building: "Bygger den første side",
      online: "Online",
    },
    created: (name: string) => `${name} er online. Glose sender dine blogindlæg dertil.`,
    openWebsite: "Åbn dit websted",
    done: "Færdig",
    tryAgain: "Prøv igen",
    notCreated: {
      "name-taken":
        "Du har allerede et repositorium med dette navn på GitHub. Prøv igen med et andet navn.",
      "no-template":
        "Glose kunne ikke finde webstedets design på GitHub. Spørg den, der satte Glose op.",
      "not-connected": "Glose er ikke længere logget ind på GitHub. Forbind GitHub igen.",
      "no-access": "Din GitHub-konto kan ikke oprette dette websted.",
      offline: "Glose kunne ikke nå GitHub. Prøv igen, når du er online.",
      "build-failed":
        "Dit websted blev lavet, men den første side kunne ikke bygges. Spørg den, der hjælper dig, med Kopiér detaljer.",
      "timed-out":
        "Dit websted blev lavet, men Glose holdt op med at vente på det. Spørg den, der hjælper dig, med Kopiér detaljer.",
      failed:
        "Glose kunne ikke oprette dit websted. Spørg den, der hjælper dig, med Kopiér detaljer.",
    },
    ownTitle: "Din egen adresse",
    ownHint:
      "Brug din egen adresse, fx bogreolen.dk, i stedet for GitHub-adressen. Den, der købte domænet, skal også tilføje den dér.",
    ownLabel: "Din egen adresse",
    ownPlaceholder: "bogreolen.dk",
    ownInvalid: "Skriv et domæne, fx bogreolen.dk.",
    ownUse: "Brug denne adresse",
    ownWaiting: (domain: string) => `${domain} · venter på adressen`,
    ownWaitingHint: (address: string) =>
      `Dine blogindlæg går til ${address}, indtil den nye adresse virker. Det kan tage op til et døgn.`,
    ownCopy: "Kopiér detaljer til den, der satte domænet op",
    ownSecure: (domain: string) => `Dit websted ligger på ${domain}`,
    ownRemove: "Fjern",
    ownFailed: "Glose kunne ikke læse dit websteds adresse på GitHub.",
    change: "Skift websted…",
    useFolder: "Skriv i en mappe på denne computer i stedet",
    useGitHub: "Brug et websted på GitHub i stedet",
    sheetTitle: "Forbind dit websted",
    intro:
      "Glose udgiver til et websted, du har på GitHub. Log først ind på GitHub. Så kan Glose nå alle dine repositories, og skriver kun i webstedets mappe med indlæg.",
    codeIntro: "Skriv denne kode på GitHub. Glose fortsætter af sig selv.",
    choose:
      "Vælg det websted, Glose sender dine blogindlæg til. Et websted står på listen, når det er sat op til Glose.",
    ready: "Klar til Glose",
    none: "Ingen af dine repositories på GitHub er sat op til Glose endnu. Den, der satte dit websted op, lægger en glose-site.json-fil i det.",
    listFailed: "Glose kunne ikke læse dine repositories på GitHub.",
    use: (name: string) => `Brug ${name}`,
    chooseFailed: {
      "not-chosen": "Vælg et websted først.",
      "not-connected": "Glose er ikke længere logget ind på GitHub. Forbind GitHub igen.",
      "no-access": "Din GitHub-konto kan ikke udgive til dette websted.",
      "not-set-up": "Dette websted er ikke sat op til Glose.",
      offline: "Glose kunne ikke nå GitHub. Prøv igen, når du er online.",
      failed: "Glose kunne ikke forbinde webstedet. Prøv igen.",
    },
    publishTo: (name: string) => `Udgiv på ${name}`,
    sending: "Sender…",
    sent: "Sendt",
    notSent: {
      "not-chosen": "Ikke sendt. Vælg dit websted i Indstillinger.",
      "not-connected": "Ikke sendt. Glose er ikke længere logget ind på GitHub.",
      "no-access":
        "Ikke sendt. Glose kan ikke udgive til dit websted. Spørg den, der satte dit websted op.",
      "not-set-up":
        "Ikke sendt. Dit websted er ikke længere sat op til Glose. Spørg den, der satte dit websted op.",
      offline: "Ikke sendt. Glose kunne ikke nå GitHub. Prøv igen, når du er online.",
      failed: "Ikke sendt. Noget gik galt på GitHub. Prøv igen.",
    },
    openSettings: "Åbn Indstillinger",
    building: (site: string) => `${site} · bygges…`,
    online: (site: string, at: Date) => `${site} · online ${clockTime.format(at)}`,
    notBuilt: (site: string) => `${site} · ikke bygget`,
    panelTitle: "Dit websted",
    post: "Blogindlæg",
    now: "Nu",
    stepSent: "Sendt",
    stepBuilding: "Bygges",
    stepOnline: "På dit websted",
    aboutAMinute: "cirka et minut",
    keepWriting: "Du kan skrive videre. Glose siger til, når det er på dit websted.",
    onlineSince: (at: Date) => `På dit websted siden ${clockTime.format(at)}`,
    openOnWebsite: "Åbn på webstedet",
    buildFailed: "Sendt, men dit websted kunne ikke bygges.",
    timedOut: "Sendt, men Glose holdt op med at vente på dit websted.",
    stillSafe: "Den forrige udgave er stadig online, og din tekst er i sikkerhed her.",
    publishAgain: "Udgiv det igen fra Forhåndsvisning, når du er klar.",
    copyDetails: "Kopiér detaljer",
    copied: "Kopieret",
    statusTitle: "Dit websted: det seneste blogindlæg, du udgav",
  },
};
