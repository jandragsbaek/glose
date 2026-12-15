const LONGEST_NAME = 80;

const ROLES: Readonly<Record<string, string>> = {
  a: "link",
  button: "button",
  select: "select",
  textarea: "editor",
  summary: "summary",
  dialog: "dialog",
  nav: "navigation",
  main: "main",
  header: "header",
  footer: "footer",
  aside: "aside",
  form: "form",
  fieldset: "fieldset",
  table: "table",
  ul: "list",
  ol: "list",
};

const INPUT_ROLES: Readonly<Record<string, string>> = {
  checkbox: "checkbox",
  radio: "radio",
  range: "slider",
  button: "button",
  submit: "button",
  reset: "button",
  file: "file",
};

const isSecret = (element: Element) =>
  element.matches("[data-debug-secret]") || element.querySelector("[data-debug-secret]") !== null;

export const clip = (text: string, most = LONGEST_NAME) => {
  const flat = text.replaceAll(/\s+/gu, " ").trim();
  return flat.length > most ? `${flat.slice(0, most - 1)}…` : flat;
};

export const isEditor = (element: Element) =>
  element instanceof HTMLTextAreaElement ||
  element.classList.contains("cm-editor") ||
  (element instanceof HTMLElement && element.isContentEditable);

export const roleOf = (element: Element): string => {
  const explicit = element.getAttribute("role");
  if (explicit !== null && explicit !== "") return explicit;
  if (isEditor(element)) return "editor";
  const tag = element.tagName.toLowerCase();
  if (/^h[1-6]$/u.test(tag)) return `heading ${tag.slice(1)}`;
  if (element instanceof HTMLInputElement) return INPUT_ROLES[element.type] ?? "textbox";
  return ROLES[tag] ?? tag;
};

const labelledBy = (element: Element) => {
  const ids = element.getAttribute("aria-labelledby");
  if (ids === null) return "";
  return ids
    .split(/\s+/u)
    .map((id) => document.getElementById(id))
    .map((label) => (label === null || isSecret(label) ? "" : label.textContent))
    .join(" ");
};

const fieldLabel = (element: Element) =>
  element instanceof HTMLInputElement ||
  element instanceof HTMLSelectElement ||
  element instanceof HTMLTextAreaElement
    ? Array.from(element.labels ?? [], (label) => label.textContent).join(" ")
    : "";

export const givenName = (element: Element) =>
  [
    element.getAttribute("aria-label") ?? "",
    labelledBy(element),
    fieldLabel(element),
    element.getAttribute("title") ?? "",
  ].find((name) => name.trim() !== "") ?? "";

export const nameOf = (element: Element): string => {
  if (element.matches("[data-debug-secret]")) return "[hidden]";
  const named = givenName(element);
  if (named !== "") return clip(named);
  if (isEditor(element) || element instanceof HTMLInputElement) {
    return clip(element.getAttribute("placeholder") ?? element.getAttribute("name") ?? "");
  }
  if (element instanceof HTMLSelectElement) return "";
  if (element.querySelector("[data-debug-secret]") !== null) return "";
  return clip(element.textContent);
};

export const classOf = (element: Element) => {
  const first = element.classList.item(0);
  return first === null ? "" : ` .${first}`;
};

export const describe = (element: Element) => {
  const name = nameOf(element);
  return `${roleOf(element)}${name === "" ? "" : ` ${JSON.stringify(name)}`}${classOf(element)}`;
};
