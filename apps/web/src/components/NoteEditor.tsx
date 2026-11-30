import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorSelection, EditorState, type Range } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  placeholder as placeholderText,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { type GraphNode, parseWikilink, type Source } from "@glose/contracts";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

import { useT } from "../i18n/I18n.tsx";
import { FormatBar, type FormatCommand, type FormatState } from "./FormatBar.tsx";
import { LinkSlip } from "./LinkSlip.tsx";
import {
  activeStyles,
  type BlockStyle,
  formattingMarks,
  setBlockStyle,
  toggleEmphasis,
} from "./proseFormatting.ts";

const LINK = /\[\[[^[\]\n]+\]\]/gu;
const BAR_ROOM = 40;

const FORMAT: Record<FormatCommand, (view: EditorView) => boolean> = {
  strong: toggleEmphasis("strong"),
  em: toggleEmphasis("em"),
  h2: setBlockStyle(2),
  h3: setBlockStyle(3),
};

const blockKey = (level: BlockStyle) => ({
  key: `Ctrl-Shift-${level}`,
  mac: `Cmd-Alt-${level}`,
  run: setBlockStyle(level),
});

const linkMark = Decoration.mark({ class: "note-editor__link" });

const linkMarks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.decorations = this.build(update.view);
    }
    build(view: EditorView) {
      const marks: Array<Range<Decoration>> = [];
      for (const { from, to } of view.visibleRanges) {
        for (const match of view.state.sliceDoc(from, to).matchAll(LINK)) {
          marks.push(linkMark.range(from + match.index, from + match.index + match[0].length));
        }
      }
      return Decoration.set(marks);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

type Slip = {
  readonly from: number;
  readonly to: number;
  readonly top: number;
  readonly query: string;
  readonly typed: boolean;
};

type Latest = {
  readonly onChange: (body: string) => void;
  readonly onBlur: () => void;
  readonly onFollow: (target: string) => boolean;
  readonly setBar: (bar: FormatState | null) => void;
  readonly showSlip: (next: Slip | null) => void;
};

type Editing = {
  readonly frame: RefObject<HTMLDivElement | null>;
  readonly latest: RefObject<Latest>;
};

type Mount = {
  readonly initial: string;
  readonly label: string;
  readonly placeholder: string;
  readonly autoFocus: boolean;
};

type NoteEditorProps = {
  readonly initial: string;
  readonly self: string;
  readonly autoFocus: boolean;
  readonly label: string;
  readonly placeholder: string;
  readonly nodes: ReadonlyArray<GraphNode>;
  readonly sources: ReadonlyArray<Source>;
  readonly onChange: (body: string) => void;
  readonly onBlur: () => void;
  readonly onFollow: (target: string) => boolean;
};

const linkAt = (state: EditorState, pos: number): string | null => {
  const line = state.doc.lineAt(pos);
  for (const match of line.text.matchAll(LINK)) {
    const start = line.from + match.index;
    if (pos >= start && pos <= start + match[0].length) {
      const target = parseWikilink(match[0].slice(2, -2)).target;
      return target === "" ? null : target;
    }
  }
  return null;
};

const below = (frame: HTMLDivElement | null, editor: EditorView, pos: number) => {
  const box = frame?.getBoundingClientRect();
  const coords = editor.coordsAtPos(pos);
  return box === undefined || coords === null ? 0 : coords.bottom - box.top + 6;
};

const openSlip = (editing: Editing, editor: EditorView, typed: boolean) => {
  const { from, to } = editor.state.selection.main;
  editing.latest.current.setBar(null);
  editing.latest.current.showSlip({
    from,
    to,
    top: below(editing.frame.current, editor, to),
    query: editor.state.sliceDoc(from, to).trim(),
    typed,
  });
};

const follow = (editing: Editing, editor: EditorView, pos: number) => {
  const target = linkAt(editor.state, pos);
  return target !== null && editing.latest.current.onFollow(target);
};

const showBar = (editing: Editing, editor: EditorView) => {
  const range = editor.state.selection.main;
  const box = editing.frame.current?.getBoundingClientRect();
  if (!editor.hasFocus || range.empty || box === undefined) {
    window.setTimeout(() => {
      if (editing.frame.current?.contains(document.activeElement) !== true) {
        editing.latest.current.setBar(null);
      }
    }, 0);
    if (range.empty) editing.latest.current.setBar(null);
    return;
  }
  const start = editor.coordsAtPos(range.from);
  const end = editor.coordsAtPos(range.to);
  if (start === null || end === null) return;
  editing.latest.current.setBar({
    top: start.top - box.top,
    bottom: end.bottom - box.top,
    below: start.top - box.top < BAR_ROOM,
    left: Math.max(0, start.left - box.left),
    tryable: false,
    ...activeStyles(editor.state),
  });
};

const noteKeymap = (editing: Editing) =>
  keymap.of([
    {
      key: "Mod-k",
      run: (editor) => {
        openSlip(editing, editor, false);
        return true;
      },
    },
    {
      key: "Mod-Enter",
      run: (editor) => follow(editing, editor, editor.state.selection.main.head),
    },
    { key: "Mod-b", run: toggleEmphasis("strong") },
    { key: "Mod-i", run: toggleEmphasis("em") },
    blockKey(2),
    blockKey(3),
    blockKey(0),
    ...defaultKeymap,
    ...historyKeymap,
  ]);

const typedLinkOpener = (editing: Editing) =>
  // oxlint-disable-next-line max-params -- CodeMirror's inputHandler calls back with the view, from, to and the typed text.
  EditorView.inputHandler.of((editor, from, to, text) => {
    const start = text === "[[" ? from : from - 1;
    const opens = text === "[[" || (text === "[" && editor.state.sliceDoc(from - 1, from) === "[");
    if (!opens || from !== to) return false;
    editor.dispatch({
      changes: { from: start, to, insert: "" },
      selection: EditorSelection.cursor(start),
    });
    openSlip(editing, editor, true);
    return true;
  });

const editorEvents = (editing: Editing) =>
  EditorView.domEventHandlers({
    mousedown: (event, editor) => {
      if (!(event.metaKey || event.ctrlKey)) return false;
      const pos = editor.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos === null || !follow(editing, editor, pos)) return false;
      event.preventDefault();
      return true;
    },
    blur: () => {
      editing.latest.current.onBlur();
      return false;
    },
  });

const noteExtensions = (editing: Editing, mount: Mount) => [
  history(),
  noteKeymap(editing),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({
    "aria-label": mount.label,
    "aria-multiline": "true",
    spellcheck: "true",
  }),
  placeholderText(mount.placeholder),
  formattingMarks,
  linkMarks,
  typedLinkOpener(editing),
  editorEvents(editing),
  EditorView.updateListener.of((update) => {
    if (update.docChanged) editing.latest.current.onChange(update.state.doc.toString());
    if (update.selectionSet || update.focusChanged || update.docChanged) {
      showBar(editing, update.view);
    }
  }),
];

const attachEditor = (
  node: HTMLDivElement | null,
  view: RefObject<EditorView | null>,
  setup: { readonly editing: Editing; readonly mount: Mount },
) => {
  if (node === null) {
    view.current?.destroy();
    view.current = null;
    return;
  }
  if (view.current !== null) return;
  view.current = new EditorView({
    parent: node,
    state: EditorState.create({
      doc: setup.mount.initial,
      extensions: noteExtensions(setup.editing, setup.mount),
    }),
  });
  if (setup.mount.autoFocus) view.current.focus();
};

const insertLink = (editor: EditorView, slip: Slip, target: string) => {
  const text = `[[${target}]]`;
  editor.dispatch({
    changes: { from: slip.from, to: slip.to, insert: text },
    selection: EditorSelection.cursor(slip.from + text.length),
    scrollIntoView: true,
  });
};

const restoreTyped = (
  editor: EditorView,
  slip: Slip,
  typed: { readonly query: string; readonly back: boolean },
) => {
  const text = `[[${typed.query}`;
  editor.dispatch({
    changes: { from: slip.from, to: slip.from, insert: text },
    selection: typed.back ? EditorSelection.cursor(slip.from + text.length) : undefined,
  });
};

function useLinkSlip(view: RefObject<EditorView | null>) {
  const [slip, setSlip] = useState<Slip | null>(null);
  const open = useRef<Slip | null>(null);
  const showSlip = (next: Slip | null) => {
    open.current = next;
    setSlip(next);
  };

  const link = (target: string) => {
    const editor = view.current;
    const opened = open.current;
    if (editor === null || opened === null) return;
    insertLink(editor, opened, target);
    showSlip(null);
    editor.focus();
  };

  const closeSlip = (query: string, back: boolean) => {
    const editor = view.current;
    const opened = open.current;
    if (opened === null) return;
    showSlip(null);
    if (editor !== null && opened.typed) restoreTyped(editor, opened, { query, back });
    if (back) editor?.focus();
  };

  return { slip, showSlip, link, closeSlip };
}

export function NoteEditor(props: NoteEditorProps) {
  const { onChange, onBlur, onFollow } = props;
  const t = useT();
  const frame = useRef<HTMLDivElement | null>(null);
  const view = useRef<EditorView | null>(null);
  const [bar, setBar] = useState<FormatState | null>(null);
  const { slip, showSlip, link, closeSlip } = useLinkSlip(view);
  const latest = useRef<Latest>({ onChange, onBlur, onFollow, setBar, showSlip });
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- a ref, not state: CodeMirror's listeners, made once, call the page's newest callbacks.
  useLayoutEffect(() => {
    latest.current = { onChange, onBlur, onFollow, setBar, showSlip };
  });
  const mount = useRef<Mount>({
    initial: props.initial,
    label: props.label,
    placeholder: props.placeholder,
    autoFocus: props.autoFocus,
  });
  const editing: Editing = { frame, latest };

  const attach = (node: HTMLDivElement | null) =>
    attachEditor(node, view, { editing, mount: mount.current });

  const format = (command: FormatCommand) => {
    const editor = view.current;
    if (editor === null) return;
    FORMAT[command](editor);
    editor.focus();
  };

  return (
    <div className="prose-editor note-editor" ref={frame}>
      <div ref={attach} />
      {bar === null ? null : (
        <FormatBar
          state={bar}
          onFormat={format}
          cite={{ short: t.links.short, title: t.links.title }}
          onCite={() => {
            const editor = view.current;
            if (editor !== null) openSlip(editing, editor, false);
          }}
        />
      )}
      {slip === null ? null : (
        <LinkSlip
          top={slip.top}
          initialQuery={slip.query}
          self={props.self}
          nodes={props.nodes}
          sources={props.sources}
          onLink={link}
          onClose={closeSlip}
        />
      )}
    </div>
  );
}
