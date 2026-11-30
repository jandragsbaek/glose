import type { SyncStep, UpdatesProblem } from "@glose/contracts";
import { nightlyOf } from "../../domain/appVersion.ts";
import { numbers, count, clockTime, shortDate } from "./format.ts";
import type { Messages } from "../en.ts";

export const settingsMessages: Pick<
  Messages,
  "updates" | "versions" | "backup" | "appearance" | "text" | "settings"
> = {
  updates: {
    version: (version: string) => {
      const nightly = nightlyOf(version);
      return nightly === null
        ? version
        : `Natversion ${shortDate.format(nightly.built)} (${numbers.format(nightly.run)})`;
    },
    check: "Søg efter opdateringer",
    checking: "Søger…",
    upToDate: "Glose er opdateret.",
    notChecked: "Ikke søgt endnu.",
    checkingLong: "Søger efter opdateringer…",
    update: "Opdater",
    restart: "Genstart for at opdatere",
    percent: (percent: number) => `${numbers.format(percent)} %`,
    downloading: (version: string, percent: number) =>
      `Henter ${version}: ${numbers.format(percent)} %`,
    available: (version: string) => `${version} er klar til at blive hentet.`,
    downloaded: (version: string) => `${version} er hentet.`,
    restartHint: "Glose lukker og åbner igen med den nye version.",
    running: (version: string) => `Du har ${version}.`,
    checked: (at: Date, today: boolean) =>
      `Søgt ${today ? `kl. ${clockTime.format(at)}` : shortDate.format(at)}.`,
    everyHour: "Glose søger hver time.",
    problemsShort: {
      "check-failed": "Ikke søgt",
      "download-failed": "Ikke hentet",
      "install-failed": "Ikke installeret",
    } satisfies Record<UpdatesProblem, string>,
    problems: {
      "check-failed": "Glose kunne ikke nå GitHub. Klik for at prøve igen.",
      "download-failed": "Hentningen stoppede. Klik for at prøve igen.",
      "install-failed": "Opdateringen blev ikke installeret. Klik for at prøve igen.",
    } satisfies Record<UpdatesProblem, string>,
  },
  versions: {
    title: "Versioner af dit arkiv",
    off: "Ingen versioner",
    offReasons: {
      "no-vault": "Glose gemmer versioner, når du har valgt et arkiv.",
      "no-git":
        "Git er ikke installeret på denne computer. Installer Git, og start Glose igen for at gemme versioner af dit arkiv.",
      "other-repository": "Arkivet ligger i et andet git-repository. Glose laver ikke commits der.",
      failed: "Git kunne ikke oprette et repository i arkivet.",
    },
    saved: (at: Date, today: boolean) =>
      `Gemt ${today ? clockTime.format(at) : shortDate.format(at)}`,
    notSavedYet: "Ikke gemt endnu",
    saving: "Gemmer…",
    syncing: "Synkroniserer…",
    unsaved: "Ændringer er ikke gemt endnu",
    changes: "Ændringer",
    allSaved: "Alt er gemt.",
    pending: "Ikke gemt endnu. Glose gemmer dem efter 5 minutter uden ændringer.",
    remote: "Remote",
    noRemote: "Kun på denne computer.",
    sync: "Synkronisering",
    synced: (at: Date, today: boolean) =>
      `Synkroniseret ${today ? clockTime.format(at) : shortDate.format(at)}.`,
    notSynced: "Ikke synkroniseret, siden Glose startede.",
    unpushed: (n: number) => `${count(n, "version", "versioner")} er ikke pushet endnu.`,
    problemsShort: {
      conflict: "Konflikt ved synkronisering",
      "sync-failed": "Ikke synkroniseret",
      "save-failed": "Ikke gemt",
    },
    problems: {
      conflict:
        "De samme linjer er ændret på denne computer og på remote. Glose beholdt alle versioner og synkroniserede ikke. Saml ændringerne med git. Så synkroniserer Glose igen.",
      "sync-failed": "Glose kunne ikke synkronisere med remote. Glose prøver igen efter næste gem.",
      "save-failed": "Git kunne ikke gemme en version. Glose prøver igen ved næste ændring.",
    },
    failure: {
      safe: "Dine versioner er i sikkerhed på denne computer.",
      titles: {
        offline: () => "Glose kunne ikke nå remote",
        "timed-out": () => "Remote svarede ikke i tide",
        "sign-in": (github) => (github ? "GitHub godtog ikke login" : "Remote godtog ikke login"),
        denied: () => "Ingen tilladelse til at pushe",
        "not-found": () => "Repositoriet blev ikke fundet",
        rejected: () => "Remote afviste pushet",
        "too-large": () => "En fil er for stor til remote",
        busy: () => "Et andet program bruger git",
        stuck: () => "En rebase eller merge er ikke færdig",
        other: () => "Git kunne ikke synkronisere",
      },
      fixes: {
        offline: () =>
          "Computeren er måske offline, eller remote er nede. Tjek forbindelsen, og synkroniser så.",
        "timed-out": () =>
          "Git ventede 2 minutter. Forbindelsen er måske langsom, eller git venter på en adgangskode eller en adgangsfrase til en SSH-nøgle, som Glose ikke kan skrive.",
        "sign-in": (github) =>
          github
            ? "Login på denne computer er måske udløbet, eller det blev fjernet på GitHub. Forbind GitHub igen."
            : "Git på denne computer kunne ikke logge ind. Kør git push i en terminal i arkivets mappe for at se, hvad git mangler, for eksempel en SSH-nøgle.",
        denied: (github) =>
          github
            ? "GitHub-kontoen, som Glose bruger, må måske ikke skrive til dette repository. Forbind GitHub med den konto, der ejer det."
            : "Det login, git bruger, må måske ikke skrive til dette repository.",
        "not-found": (github) =>
          github
            ? "Repositoriet har måske fået nyt navn eller er slettet, eller kontoen, som Glose bruger, kan ikke se det. Tjek det på GitHub, eller forbind GitHub igen."
            : "Repositoriet har måske fået nyt navn eller er slettet, eller dette login kan ikke se det. Tjek adressen under Indstillinger, Backup.",
        rejected: () =>
          "En regel på remote, for eksempel en beskyttet branch, blokerer måske pushet. Synkroniser igen. Hvis det fejler igen, så tjek reglerne på remote.",
        "too-large": (_github, file) =>
          `${file ?? "En fil"} er større, end remote tager imod (GitHub tager op til 100 MB). Glose kan ikke pushe de versioner, der indeholder den. Flyt filen ud af arkivet, og fjern den fra de versioner med git.`,
        busy: () =>
          "Luk det andet program, og synkroniser så. Hvis intet program bruger git, så slet filen .git/index.lock i arkivets mappe.",
        stuck: () =>
          "Nogen startede en rebase eller en merge i arkivet med git. Glose rører den ikke. Gør den færdig eller stop den med git (for eksempel git rebase --abort), og synkroniser så.",
        other: () => "Kopiér detaljerne, og giv dem til en, der kender git.",
      },
      tried: (at: Date, today: boolean, step: SyncStep) =>
        `Prøvede ${today ? clockTime.format(at) : shortDate.format(at)}, ${
          { check: "under kontrol af arkivet", fetch: "under hentning", push: "under push" }[step]
        }. Glose prøver igen efter næste gem.`,
      connect: "Forbind GitHub igen",
      syncNow: "Synkroniser nu",
      syncing: "Synkroniserer…",
      details: "Tekniske detaljer",
      gitSaid: "Hvad git sagde",
      copy: "Kopiér detaljer",
      copied: "Kopieret",
      copyFailed: "Glose kunne ikke kopiere. Markér teksten nedenfor, og kopiér den.",
      results: {
        synced: "Synkroniseret.",
        later: "Glose gemmer først dine ændringer og synkroniserer så.",
        conflict: "Ikke synkroniseret: de samme linjer er ændret på denne computer og på remote.",
        failed: "Stadig ikke synkroniseret.",
        "no-remote": "Der er intet remote at synkronisere med.",
        off: "Glose gemmer ingen versioner nu.",
      },
    },
    endDay: "Afslut dagen",
    endDayHint: "Skriv én linje om i dag. Glose gemmer den som en version og synkroniserer den.",
    summary: "I dag",
    summaryPlaceholder: "Læste Arendt, skrev to noter",
    dayEnded: "Dagen er gemt som en version.",
  },
  backup: {
    title: "Backup",
    versions: "Versioner",
    onlyHere: "Kun på denne computer",
    lastSaved: "Sidst gemt",
    savedAt: (at: Date, today: boolean) =>
      today ? `I dag ${clockTime.format(at)}` : shortDate.format(at),
    risk: "Hvis computeren bliver væk eller går i stykker, mister du dit arkiv med den.",
    backUpToGitHub: "Tag backup på GitHub",
    useRemote: "Brug et andet git-remote",
    backedUpTo: "Backup på",
    lastSync: "Sidst synkroniseret",
    github: "GitHub",
    notConnected: "Ikke forbundet",
    disconnectGitHub: "Afbryd GitHub",
    stop: "Stop backup",
    stopQuestion: (place: string) =>
      `Stop backup? Glose beholder alle versioner på denne computer, og kopien på ${place} bliver, som den er.`,
    keep: "Fortsæt backup",
    step: (n: number, of: number) => `Trin ${n} af ${of}`,
    intro:
      "GitHub gemmer en privat kopi af alle versioner, gratis. Kun du kan se den, og senere kan du åbne dit arkiv på en anden computer.",
    connect: "Forbind GitHub",
    noAccount: "Ingen GitHub-konto?",
    createAccount: "Opret en gratis",
    unavailable:
      "Denne udgave af Glose kan ikke forbinde til GitHub. Du kan stadig bruge et andet git-remote.",
    codeIntro: "Skriv denne kode på GitHubs side. Så kan Glose oprette dit private repository.",
    code: "Kode til GitHub",
    copy: "Kopiér kode",
    copied: "Kopieret",
    openAgain: "Åbn GitHub igen",
    waiting: "Venter på GitHub. Skriv koden på siden, der åbnede. Glose fortsætter selv.",
    cancel: "Annullér",
    signedIn: (login: string) => `Logget ind på GitHub som ${login}.`,
    otherAccount: "Brug en anden konto",
    repository: "Navn på repository",
    repositoryHint:
      "Privat. Glose opretter det, hvis du ikke har et repository med det navn. Har du et, bruger Glose det.",
    repositoryInvalid: "Brug kun bogstaver, tal og tegnene - _ og .",
    backUp: "Tag backup",
    backingUp: "Tager backup…",
    done: "Backup taget. Alle versioner er på GitHub nu, og Glose holder dem opdateret efter hvert gem.",
    close: "Færdig",
    reconnected:
      "Forbundet til GitHub igen. Glose synkroniserer dine versioner nu; panelet Versioner viser, hvordan det går.",
    remoteIntro:
      "Glose pusher til et git-remote, du allerede har, med dit eget git-login: en SSH-nøgle eller en credential helper.",
    remoteUrl: "Adresse på remote",
    remotePlaceholder: "git@example.com:dig/glose-arkiv.git",
    useThisRemote: "Brug dette remote",
    checking: "Tjekker…",
    remoteDone: "Backup taget. Glose holder remote opdateret efter hvert gem.",
    problems: {
      declined: "Du sagde nej på GitHub, så Glose er ikke forbundet.",
      "timed-out": "Koden udløb, før GitHub fik den. Forbind igen for at få en ny kode.",
      expired: "GitHub godtager ikke længere login. Forbind igen.",
      failed: "Glose kunne ikke forbinde til GitHub. Prøv igen.",
    },
    refused: {
      "versions-off": "Glose gemmer ingen versioner nu, så der er intet at tage backup af.",
      "github-not-connected": "Glose er ikke forbundet til GitHub nu. Forbind igen.",
      "public-repository":
        "Du har et offentligt repository med det navn. Glose lægger aldrig dit arkiv, hvor alle kan læse det. Vælg et andet navn.",
      "github-failed": "GitHub oprettede ikke dit repository. Prøv igen om lidt.",
      unreachable:
        "Git kunne ikke nå det remote eller kunne ikke logge ind på det. Tjek adressen, og at git på denne computer kan pushe dertil.",
      "other-vault":
        "Det remote indeholder et andet arkiv. Glose blander ikke to arkiver. Brug et tomt remote eller arkivets eget.",
    },
  },
  appearance: {
    title: "Udseende",
    mode: "Lyst eller mørkt",
    modes: { light: "Lyst", dark: "Mørkt", system: "Som computeren" },
    systemNow: {
      light: "Computeren er lys nu.",
      dark: "Computeren er mørk nu.",
    },
    theme: "Tema",
    themes: { lapis: "Lapis", murex: "Murex", sepia: "Sepia" },
    hint: "Hvert tema findes i en lys og en mørk udgave.",
  },
  text: {
    title: "Tekst",
    lead: "Sådan ser dine ord ud, mens du skriver.",
    sampleLabel: "Et eksempel på din tekst",
    faceSample: "Ag",
    sizeGlyph: "A",
    sample: "Ahrens siger det enkelt: at skrive er det medie, tænkningen sker i.",
    sampleLetters: "Æble, ø og å.",
    sampleNote: "At skrive er tænkningens medie",
    sampleCall: "AHR 2017 · s. 26",
    lineLength: (width: string, characters: number) =>
      `${width}: omkring ${numbers.format(characters)} tegn på en linje`,
    scope:
      "For alle tekster på denne computer. Forhåndsvisning viser indlægget, som læserne vil se det.",
    face: "Skrift",
    faces: { plain: "Enkel", book: "Bog", typewriter: "Skrivemaskine" },
    size: "Tekststørrelse",
    sizeLabel: (size: number) => `${numbers.format(size)} pixel`,
    sizeHint: (size: number) => `${numbers.format(size)} er standardstørrelsen.`,
    width: "Bredde",
    widths: { narrow: "Smal", standard: "Standard", wide: "Bred" },
    focusLead: "skjuler alt på skrivebordet undtagen din tekst.",
    focusWays: "Knappen Fokus på skrivebordet, eller",
    overview: "Vis et overblik ved siden af teksten",
    overviewLead:
      "Et lille billede af hele teksten i skrivebordets højre kant, i Skriv. Klik på det for at gå til et sted, eller træk i rammen for at rulle. Det vises, når vinduet har plads til det.",
  },
  settings: {
    title: "Indstillinger",
    language: "Sprog i programmet",
    vaultFolder: "Arkiv",
    vaultFolderHint: "Skift af mappe kommer i en senere version.",
    site: "Dit websted",
    siteNotChosen: "Ikke valgt endnu.",
    sections: "Dele af Indstillinger",
    close: "Luk Indstillinger",
    closeKey: "Esc",
    siteHint: "Glose skriver blogindlæg i src/_posts i denne mappe.",
  },
};
