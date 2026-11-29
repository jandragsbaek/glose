import { type FoundPage, type ImportText, type Language, pageAuthorship } from "@glose/contracts";

export const linkSafe = (text: string): string =>
  text
    .replace(/[<>:"/\\?*\u0000-\u001F]/g, " ")
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    .replace(/\|/g, "-")
    .replace(/[#^]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.md$/i, "")
    .trim();

const dateOnly = (text: string | null): string | null => {
  const value = text?.trim() ?? "";
  if (value === "") return null;
  const iso = /^(\d{4}-\d{2}-\d{2})T/.exec(value);
  return iso?.[1] ?? value.slice(0, 40);
};

export const sourceOfPage = (page: FoundPage, markdown: string, today: string): ImportText => {
  const { familyName, givenName, firstPublished, site } = pageAuthorship(page);
  return {
    familyName: linkSafe(familyName).slice(0, 40).trim() || "Web",
    givenName,
    title: linkSafe(page.title).trim() || linkSafe(site),
    firstPublished,
    edition: null,
    editionYear: null,
    publisher: null,
    translator: null,
    kind: "article",
    articleType: page.articleType,
    otherAuthors: [],
    container: site,
    published: dateOnly(page.published),
    volume: null,
    issue: null,
    pages: null,
    url: page.url,
    doi: null,
    accessed: today,
    part: null,
    markdown,
  };
};

const literal = (text: string) => text.replace(/[\\[\]]/g, (mark) => `\\${mark}`);

export const footnoteDefined = (body: string, label: string) =>
  new RegExp(`^[ \t]{0,3}\\[\\^${label}\\]:`, "m").test(body);

const RELATED_LINE = /^(Related|Se også):[ \t]*(.*)$/m;
const RELATED: Record<Language, string> = { en: "Related", da: "Se også" };

export const withResearch = (
  body: string,
  footnotes: ReadonlyArray<{ readonly label: string; readonly text: string }>,
  related: ReadonlyArray<string>,
  language: Language,
): string => {
  let text = body.replace(/\r\n?/g, "\n").trimEnd();
  const fresh = related.filter(
    (name) => !text.toLocaleLowerCase("und").includes(`[[${name.toLocaleLowerCase("und")}]]`),
  );
  if (fresh.length > 0) {
    const links = fresh.map((name) => `[[${name}]]`).join(", ");
    const line = RELATED_LINE.exec(text);
    if (line !== null) {
      const end = line.index + line[0].length;
      text = `${text.slice(0, end).trimEnd()}${line[2]!.trim() === "" ? " " : ", "}${links}${text.slice(end)}`;
    } else {
      const firstFootnote = /^[ \t]{0,3}\[\^[^\]\s]+\]:/m.exec(text);
      const at = firstFootnote?.index ?? text.length;
      const before = text.slice(0, at).trimEnd();
      const after = text.slice(at);
      text = [before, `${RELATED[language]}: ${links}`, after]
        .filter((part) => part.trim() !== "")
        .join("\n\n");
    }
  }
  const lines = footnotes.map(
    ({ label, text: note }) => `[^${label}]: ${note.replace(/\s+/g, " ").trim()}`,
  );
  return lines.length === 0 ? text : `${text}\n\n${lines.join("\n\n")}`;
};

export const footnoteOf = (text: string, source: string, paragraph: number): string =>
  `“${literal(text)}” [[${source}]], ¶ ${paragraph}`;
