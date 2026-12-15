import { classOf, clip, describe, givenName, isEditor, roleOf } from "./describe.ts";

const MOST_LINES = 600;
const LONGEST_TEXT = 80;

const CONTAINERS = new Set([
  "dialog",
  "nav",
  "main",
  "header",
  "footer",
  "aside",
  "form",
  "fieldset",
  "section",
  "article",
  "table",
  "ul",
  "ol",
  "dl",
  "details",
  "menu",
]);

const CONTAINER_ROLES = new Set([
  "dialog",
  "alertdialog",
  "navigation",
  "main",
  "region",
  "group",
  "list",
  "listbox",
  "menu",
  "tablist",
  "tabpanel",
  "toolbar",
  "radiogroup",
  "grid",
  "tree",
]);

const CONTROLS = new Set(["a", "button", "input", "select", "summary", "label"]);

const CONTROL_ROLES = new Set([
  "button",
  "link",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "option",
  "menuitem",
  "slider",
  "textbox",
  "combobox",
  "img",
]);

const LIVE_ROLES = new Set(["alert", "status", "log", "progressbar", "tooltip"]);

const TEXT_BLOCKS = new Set([
  "p",
  "li",
  "td",
  "th",
  "dt",
  "dd",
  "figcaption",
  "blockquote",
  "caption",
  "legend",
  "small",
  "code",
  "pre",
  "span",
  "em",
  "strong",
  "time",
  "kbd",
  "abbr",
]);

const SKIPPED = new Set(["script", "style", "template", "svg", "noscript", "option"]);

const isShown = (element: Element) =>
  !element.hasAttribute("hidden") &&
  element.getAttribute("aria-hidden") !== "true" &&
  element.checkVisibility({ checkVisibilityCSS: true });

const STATES: ReadonlyArray<readonly [string, string]> = [
  ["aria-current", "current"],
  ["aria-expanded", "expanded"],
  ["aria-pressed", "pressed"],
  ["aria-selected", "selected"],
  ["aria-checked", "checked"],
  ["aria-invalid", "invalid"],
  ["aria-busy", "busy"],
  ["aria-disabled", "disabled"],
];

const ariaStates = (element: Element) =>
  STATES.flatMap(([attribute, name]) => {
    const value = element.getAttribute(attribute);
    if (value === null || value === "false") return [];
    return [value === "true" ? name : `${name}=${value}`];
  });

const inputKind = (input: HTMLInputElement) => {
  if (input.type === "checkbox" || input.type === "radio") {
    return [input.checked ? "checked" : "unchecked"];
  }
  if (input.type === "range") return [];
  return [input.value === "" ? "empty" : `${input.value.length} chars`];
};

const inputStates = (input: HTMLInputElement) =>
  input.required ? [...inputKind(input), "required"] : inputKind(input);

const fieldStates = (element: Element) => {
  if (element instanceof HTMLInputElement) return inputStates(element);
  if (element instanceof HTMLSelectElement) {
    return [`chosen ${JSON.stringify(clip(element.selectedOptions[0]?.text ?? ""))}`];
  }
  if (isEditor(element)) return [`${element.textContent.length} chars`];
  if (element instanceof HTMLDetailsElement) return [element.open ? "open" : "closed"];
  return [];
};

const statesOf = (element: Element) => {
  const states = [
    ...ariaStates(element),
    ...fieldStates(element),
    ...(element.matches(":disabled") ? ["disabled"] : []),
    ...(element === document.activeElement ? ["focused"] : []),
  ];
  return states.length === 0 ? "" : ` [${states.join(", ")}]`;
};

const SECRET = "[data-debug-secret]";

const holdsSecret = (element: Element) => element.querySelector(SECRET) !== null;

const CLICKABLE_INSIDE =
  "button, a, input, select, textarea, [role], [contenteditable='true'], .cm-editor";

const hasStructure = (element: Element) =>
  element.querySelector(`${CLICKABLE_INSIDE}, ul, ol, table`) !== null;

const ownText = (element: Element) =>
  clip(
    Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? "")
      .join(" "),
    LONGEST_TEXT,
  );

class Lines {
  readonly lines: Array<string> = [];
  cut = 0;

  add(depth: number, line: string) {
    if (this.lines.length >= MOST_LINES) {
      this.cut += 1;
      return;
    }
    this.lines.push(`${"  ".repeat(depth)}${line}`);
  }
}

const isControl = (tag: string, role: string) =>
  /^h[1-6]$/u.test(tag) || CONTROLS.has(tag) || CONTROL_ROLES.has(role);

const isContainer = (tag: string, role: string) => CONTAINERS.has(tag) || CONTAINER_ROLES.has(role);

const addText = (out: Lines, depth: number, text: string) => {
  if (text !== "") out.add(depth, `text ${JSON.stringify(text)}`);
};

const addLive = (element: Element, depth: number, out: Lines) => {
  const text = clip(element.textContent, 300);
  if (text !== "") {
    out.add(depth, `${roleOf(element)} ${JSON.stringify(text)}${classOf(element)}`);
  }
};

const addContainer = (element: Element, depth: number, out: Lines) => {
  const tag = element.tagName.toLowerCase();
  const name = givenName(element);
  const shown = (tag !== "section" && tag !== "article") || name !== "";
  if (shown) {
    const named = name === "" ? "" : ` ${JSON.stringify(clip(name))}`;
    out.add(depth, `${roleOf(element)}${named}${classOf(element)}${statesOf(element)}`);
  }
  walkChildren(element, shown ? depth + 1 : depth, out);
};

const walk = (element: Element, depth: number, out: Lines): void => {
  const tag = element.tagName.toLowerCase();
  if (SKIPPED.has(tag) || !isShown(element)) return;
  const role = element.getAttribute("role") ?? "";
  if (element.matches(SECRET)) {
    out.add(depth, "secret [hidden]");
  } else if (holdsSecret(element)) {
    if (isContainer(tag, role)) addContainer(element, depth, out);
    else walkChildren(element, depth, out);
  } else if (LIVE_ROLES.has(role) || element.hasAttribute("aria-live")) {
    addLive(element, depth, out);
  } else if (tag === "label" && hasStructure(element)) {
    walkControls(element, depth, out);
  } else if (isEditor(element) || isControl(tag, role)) {
    out.add(depth, `${describe(element)}${statesOf(element)}`);
  } else if (isContainer(tag, role)) {
    addContainer(element, depth, out);
  } else if (TEXT_BLOCKS.has(tag) && !hasStructure(element)) {
    addText(out, depth, clip(element.textContent, LONGEST_TEXT));
  } else {
    addText(out, depth, ownText(element));
    walkChildren(element, depth, out);
  }
};

function walkControls(label: Element, depth: number, out: Lines) {
  for (const child of label.children) {
    if (child.matches(CLICKABLE_INSIDE) || hasStructure(child)) walk(child, depth, out);
  }
}

function walkChildren(element: Element, depth: number, out: Lines) {
  for (const child of element.children) walk(child, depth, out);
}

export const screenOutline = (root: Element = document.body): string => {
  const out = new Lines();
  walkChildren(root, 0, out);
  if (out.cut > 0) out.lines.push(`… ${out.cut} more lines cut`);
  return out.lines.join("\n");
};
