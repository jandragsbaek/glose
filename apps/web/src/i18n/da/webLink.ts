import type { Messages } from "../en.ts";

export const webLinkMessages: Pick<Messages, "webLink"> = {
  webLink: {
    short: "Link",
    name: "Weblink",
    cannot: "Vælg ord i ét afsnit, uden en henvisning.",
    slipLabel: (words: string) => `Weblink for “${words}”`,
    slipNew: "Nyt weblink",
    address: "Adresse",
    addressHint: "En webside, fx example.com/indlaeg. Glose tilføjer https://.",
    words: "Ord",
    wordsHint: "De ord, læserne klikker på",
    invalid: "Skriv adressen på en webside, fx example.com/indlaeg.",
    noWords: "Skriv de ord, læserne klikker på.",
    open: "Åbn",
    remove: "Fjern link",
    add: "Tilføj link",
    save: "Gem",
    tipHint: (mac: boolean) => `${mac ? "⌘-klik" : "Ctrl-klik"} åbner den`,
    added: (words: string) => `Link på “${words}”`,
    removed: (words: string) => `Fjernede linket fra “${words}”`,
  },
};
