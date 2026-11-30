import { EditorSelection, type EditorState, type Range } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  hoverTooltip,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import {
  findReferences,
  findWebLinks,
  opensAsLink,
  webAddress,
  type WebLinkToken,
} from "@glose/contracts";

import { touches } from "./proseFormatting.ts";

export interface WebLinkTarget {
  readonly from: number;
  readonly to: number;
  readonly link: WebLinkToken | null;
  readonly words: string;
}

const hidden = Decoration.replace({});
const marker = Decoration.mark({ class: "prose-mark" });
const linkWords = Decoration.mark({ class: "prose-link" });

const build = (state: EditorState): DecorationSet => {
  const ranges: Array<Range<Decoration>> = [];
  for (const link of findWebLinks(state.doc.toString())) {
    const empty = link.textEnd === link.textStart;
    const shown = empty || touches(state, link.start, link.end);
    const mark = (from: number, to: number) =>
      (shown || state.sliceDoc(from, to).includes("\n") ? marker : hidden).range(from, to);
    if (link.textStart > link.start) ranges.push(mark(link.start, link.textStart));
    if (!empty) ranges.push(linkWords.range(link.textStart, link.textEnd));
    ranges.push(mark(link.textEnd, link.end));
  }
  return Decoration.set(ranges, true);
};

export const webLinkMarks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view.state);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet) this.decorations = build(update.state);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const linkOnWords = (state: EditorState, pos: number) =>
  findWebLinks(state.doc.toString()).find(
    (link) => link.textStart < link.textEnd && link.textStart <= pos && pos <= link.textEnd,
  ) ?? null;

export const webLinkTip = (hint: string) =>
  hoverTooltip((view, pos) => {
    const link = linkOnWords(view.state, pos);
    if (link === null) return null;
    return {
      pos: link.textStart,
      end: link.textEnd,
      above: true,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "prose-link-tip";
        dom.setAttribute("aria-hidden", "true");
        const address = document.createElement("span");
        address.className = "prose-link-tip__address";
        address.textContent = link.address;
        dom.append(address);
        if (opensAsLink(link.address)) {
          const keys = document.createElement("span");
          keys.className = "prose-link-tip__hint";
          keys.textContent = hint;
          dom.append(keys);
        }
        return { dom };
      },
    };
  });

export const openAddress = (address: string) => {
  if (opensAsLink(address)) window.open(address, "_blank", "noopener,noreferrer");
};

export const openOnModClick = (mac: boolean) =>
  EditorView.domEventHandlers({
    mousedown: (event, view) => {
      if (!(mac ? event.metaKey : event.ctrlKey) || event.button !== 0) return false;
      const words = event.target instanceof Element ? event.target.closest(".prose-link") : null;
      if (words === null) return false;
      const link = linkOnWords(view.state, view.posAtDOM(words));
      if (link === null || !opensAsLink(link.address)) return false;
      event.preventDefault();
      openAddress(link.address);
      return true;
    },
  });

const trimmed = (state: EditorState, from: number, to: number) => {
  const text = state.sliceDoc(from, to);
  const start = from + (text.length - text.trimStart().length);
  return { from: start, to: Math.max(start, to - (text.length - text.trimEnd().length)) };
};

export const webLinkTarget = (state: EditorState): WebLinkTarget | null => {
  const range = state.selection.main;
  const body = state.doc.toString();
  const link = findWebLinks(body).find((each) =>
    range.empty
      ? each.start <= range.head && range.head <= each.end
      : range.from < each.end && each.start < range.to,
  );
  if (link !== undefined) {
    return {
      from: link.start,
      to: link.end,
      link,
      words: body.slice(link.textStart, link.textEnd),
    };
  }
  if (range.empty) return { from: range.head, to: range.head, link: null, words: "" };
  const { from, to } = trimmed(state, range.from, range.to);
  const words = body.slice(from, to);
  if (
    words === "" ||
    /[\n[\]]/u.test(words) ||
    findReferences(body).some((token) => from < token.end && token.start < to)
  ) {
    return null;
  }
  return { from, to, link: null, words };
};

const WEB_ADDRESS = /^[Hh][Tt][Tt][Pp][Ss]?:\/\/\S+$/u;

export const linkOnPaste = EditorView.domEventHandlers({
  paste: (event, view) => {
    const pasted = event.clipboardData?.getData("text/plain").trim() ?? "";
    if (!WEB_ADDRESS.test(pasted) || view.state.selection.ranges.length > 1) return false;
    if (view.state.selection.main.empty) return false;
    const target = webLinkTarget(view.state);
    const address = webAddress(pasted);
    if (target === null || target.link !== null || address === null) return false;
    const insert = `[${target.words}](${address})`;
    event.preventDefault();
    view.dispatch({
      changes: { from: target.from, to: target.to, insert },
      selection: EditorSelection.cursor(target.from + insert.length),
      scrollIntoView: true,
      userEvent: "input.paste",
    });
    return true;
  },
});

export const linkedText = (target: WebLinkTarget, address: string, words: string): string =>
  target.link !== null && target.link.end === target.link.textEnd + 1
    ? `<${address}>`
    : `[${words}](${address})`;
