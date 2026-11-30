import { type FoundPage, type ImportText, type Language, pageAuthorship } from "@glose/contracts";

export const linkSafe = (text: string): string =>
  text
    .replaceAll(/[<>:"/\\?*\u0000-\u001F]/gu, " ")
    .replaceAll("[", "(")
    .replaceAll("]", ")")
    .replaceAll("|", "-")
    .replaceAll(/[#^]/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim()
    .replace(/\.md$/iu, "")
    .trim();

const dateOnly = (text: string | null): string | null => {
  const value = text?.trim() ?? "";
  if (value === "") return null;
  const iso = /^(\d{4}-\d{2}-\d{2})T/u.exec(value);
  return iso?.[1] ?? value.slice(0, 40);
};

const orElse = (text: string, fallback: string) => (text === "" ? fallback : text);

export const sourceOfPage = (page: FoundPage, markdown: string, today: string): ImportText => {
  const { familyName, givenName, firstPublished, site } = pageAuthorship(page);
  return {
    familyName: orElse(linkSafe(familyName).slice(0, 40).trim(), "Web"),
    givenName,
    title: orElse(linkSafe(page.title).trim(), linkSafe(site)),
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

const literal = (text: string) => text.replaceAll(/[\\[\]]/gu, (mark) => `\\${mark}`);

export const footnoteDefined = (body: string, label: string) =>
  new RegExp(`^[ \t]{0,3}\\[\\^${label}\\]:`, "mu").test(body);

const RELATED_LINE = /^(Related|Se også):[ \t]*(.*)$/mu;
const RELATED: Record<Language, string> = { en: "Related", da: "Se også" };

interface Research {
  readonly footnotes: ReadonlyArray<{ readonly label: string; readonly text: string }>;
  readonly related: ReadonlyArray<string>;
  readonly language: Language;
}

const withRelated = (text: string, links: string, language: Language): string => {
  const line = RELATED_LINE.exec(text);
  if (line === null) {
    const firstFootnote = /^[ \t]{0,3}\[\^[^\]\s]+\]:/mu.exec(text);
    const at = firstFootnote?.index ?? text.length;
    const before = text.slice(0, at).trimEnd();
    const after = text.slice(at);
    return [before, `${RELATED[language]}: ${links}`, after]
      .filter((part) => part.trim() !== "")
      .join("\n\n");
  }
  const [whole, , listed = ""] = line;
  const end = line.index + whole.length;
  return `${text.slice(0, end).trimEnd()}${listed.trim() === "" ? " " : ", "}${links}${text.slice(end)}`;
};

export const withResearch = (body: string, { footnotes, related, language }: Research): string => {
  let text = body.replaceAll(/\r\n?/gu, "\n").trimEnd();
  const fresh = related.filter(
    (name) => !text.toLocaleLowerCase("und").includes(`[[${name.toLocaleLowerCase("und")}]]`),
  );
  if (fresh.length > 0) {
    text = withRelated(text, fresh.map((name) => `[[${name}]]`).join(", "), language);
  }
  const lines = footnotes.map(
    ({ label, text: note }) => `[^${label}]: ${note.replaceAll(/\s+/gu, " ").trim()}`,
  );
  return lines.length === 0 ? text : `${text}\n\n${lines.join("\n\n")}`;
};

export const footnoteOf = (text: string, source: string, paragraph: number): string =>
  `“${literal(text)}” [[${source}]], ¶ ${paragraph}`;
