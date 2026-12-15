import type { Messages } from "../en.ts";
import { numbers } from "./format.ts";

export const debugMessages: Pick<Messages, "debug"> = {
  debug: {
    section: "Fejlsøgning",
    title: "Fejlsøgning",
    record: "Optag oplysninger til fejlsøgning",
    recordLead:
      "Glose husker de sidste 50 sider, klik og fejl i hukommelsen, aldrig det, du skriver. En fejlrapport gemmer dem sammen med det, der er på skærmen nu.",
    ways: "Gem en rapport fra statuslinjen eller med",
    share:
      "En rapport indeholder et billede af vinduet og teksten på skærmen. Læs den, før du sender den til nogen.",
    kept: (reports: number, days: number) =>
      `Glose gemmer de nyeste ${numbers.format(reports)} rapporter i ${numbers.format(days)} dage.`,
    save: "Fejlrapport",
    saveTitle: (keys: string) => `Gem en fejlrapport (${keys})`,
    saving: "Gemmer rapport…",
    saved: "Fejlrapport gemt",
    file: "Fil",
    handOver: "Send filen med et par ord om, hvad der gik galt.",
    showInFolder: "Vis i mappe",
    copyPath: "Kopiér sti",
    copied: "Kopieret",
    notSaved: "Rapporten blev ikke gemt",
    downloaded:
      "Glose kunne ikke gemme rapporten på denne computer. Browseren hentede den i stedet.",
    off: "Fejlsøgning er slået fra. Slå den til i Indstillinger under Fejlsøgning.",
  },
};
