import type { ZoomTransform } from "d3-zoom";

import { labelAlpha, type LayoutLink, type LayoutNode } from "./layout.ts";
import { type Box, labelCenter } from "./canvasGeometry.ts";
import {
  CALL_FONT,
  drawLabelLines,
  type LabelItem,
  type LabelScene,
  type LabelText,
  labelTop,
  liftOf,
  LINE_HEIGHT,
  NOTE_FONT,
  placeLabels,
  SOURCE_FONT,
} from "./canvasLabel.ts";
import type { Palette } from "./canvasPalette.ts";
import { drawCallLabel, drawNode, namedAlways } from "./canvasNode.ts";
import { type DraftMark, drawDraft } from "./canvasDraft.ts";
import {
  drawStopTabs,
  drawTrailLine,
  layoutStopTabs,
  STOP_HEIGHT,
  type StopTab,
} from "./canvasTrail.ts";
import { strokeLinks } from "./canvasLink.ts";
import type { NodeLabel } from "./GraphCanvas.ts";

export const CALL_HEIGHT = 17;
const FADED = 0.14;
const MARKED = 0.6;
const GHOST = 0.5;

const STOP_FONT = '700 11px "Courier Prime", ui-monospace, monospace';
const STOP_LOOK = { height: STOP_HEIGHT, font: STOP_FONT } as const;

export interface CanvasState {
  readonly context: CanvasRenderingContext2D;
  readonly palette: Palette;
  readonly transform: ZoomTransform;
  readonly ratio: number;
  readonly width: number;
  readonly height: number;
  readonly nodes: ReadonlyArray<LayoutNode>;
  readonly links: ReadonlyArray<LayoutLink>;
  readonly byId: ReadonlyMap<string, LayoutNode>;
  readonly neighbours: ReadonlyMap<string, ReadonlySet<string>>;
  readonly labels: ReadonlyMap<string, NodeLabel>;
  readonly text: LabelText;
  readonly selected: string | null;
  readonly matches: ReadonlySet<string> | null;
  readonly trail: ReadonlyArray<string>;
  readonly cited: ReadonlySet<string>;
  readonly ai: ReadonlySet<string>;
  readonly focus: string | null;
  readonly dim: number;
  readonly keepClear: ReadonlyArray<Box>;
  readonly draft: DraftMark | null;
}

const marked = (state: CanvasState, id: string): boolean => {
  return state.cited.has(id) || state.trail.includes(id);
};

const inFocus = (state: CanvasState, id: string): boolean => {
  return id === state.focus || (state.neighbours.get(state.focus ?? "")?.has(id) ?? false);
};

const nodeAlpha = (state: CanvasState, node: LayoutNode): number => {
  let alpha = 1;
  if (state.matches !== null && !state.matches.has(node.id)) alpha = FADED;
  if (state.focus !== null && state.dim > 0 && !inFocus(state, node.id)) {
    alpha *= 1 - (1 - FADED) * state.dim;
  }
  const kept = marked(state, node.id) || state.matches?.has(node.id) === true;
  return kept ? Math.max(alpha, MARKED) : alpha;
};

const drawLinks = (state: CanvasState, focused: boolean): void => {
  const { k } = state.transform;
  const quiet = state.trail.length > 0 || state.cited.size > 0 ? 0.55 : 1;
  strokeLinks(state.context, state.links, {
    alpha:
      quiet * (state.matches === null ? 1 : 0.35) * (focused ? 1 - (1 - FADED) * state.dim : 1),
    color: state.palette.lineStrong,
    width: 1 / k,
  });
  if (!focused) return;
  const touching = state.links.filter(
    (link) => link.source.id === state.focus || link.target.id === state.focus,
  );
  strokeLinks(state.context, touching, {
    alpha: state.dim * (state.trail.length > 0 ? 0.6 : 1),
    color: state.trail.length > 0 ? state.palette.ink : state.palette.accent,
    width: 1.4 / k,
  });
};

const drawNodes = (state: CanvasState, focused: boolean): void => {
  const context = state.context;
  const palette = state.palette;
  const pen = { context, palette };
  const { k } = state.transform;
  for (const node of state.nodes) {
    context.globalAlpha = nodeAlpha(state, node);
    const lit = node.kind !== "note" || (focused && node.id === state.focus);
    drawNode(pen, node, { lit, holdsAiText: state.ai.has(node.id), zoom: k });
    const cited = state.cited.has(node.id);
    if (cited) {
      context.strokeStyle = palette.accent;
      context.lineWidth = 1.5 / k;
      context.beginPath();
      context.arc(node.x ?? 0, node.y ?? 0, node.radius + 3.5 / k, 0, Math.PI * 2);
      context.stroke();
    }
    if (node.id === state.selected) {
      context.globalAlpha = 1;
      context.strokeStyle = palette.gold;
      context.lineWidth = 2.5 / k;
      context.beginPath();
      context.arc(node.x ?? 0, node.y ?? 0, node.radius + (cited ? 7 : 3.5) / k, 0, Math.PI * 2);
      context.stroke();
    }
  }
};

const drawTrail = (state: CanvasState): void => {
  const stops = state.trail.flatMap((id) => state.byId.get(id) ?? []);
  const points = stops.map((node): [number, number] => [node.x ?? 0, node.y ?? 0]);
  const stroke = { lineWidth: 3 / state.transform.k, color: state.palette.accent };
  drawTrailLine(state.context, points, stroke);
};

const stopTabs = (state: CanvasState): ReadonlyArray<StopTab> => {
  const { k, x, y } = state.transform;
  state.context.font = STOP_FONT;
  const stops = state.trail.flatMap((id, index) => {
    const node = state.byId.get(id);
    if (node === undefined) return [];
    const number = index + 1;
    const width = Math.max(STOP_HEIGHT, state.context.measureText(String(number)).width + 10);
    const nodeTop = (node.y ?? 0) * k + y - node.radius * k;
    return [{ cx: (node.x ?? 0) * k + x, nodeTop, width, number, here: id === state.selected }];
  });
  return layoutStopTabs(stops, STOP_HEIGHT, state.height);
};

const offScreen = (state: CanvasState, sx: number, sy: number): boolean => {
  const margin = 220;
  return sx < -margin || sy < -margin || sx > state.width + margin || sy > state.height + margin;
};

const isStrong = (state: CanvasState, node: LayoutNode, scene: LabelScene): boolean => {
  return (
    namedAlways(node, state.selected) ||
    marked(state, node.id) ||
    (scene.focused && inFocus(state, node.id)) ||
    (scene.showMatches && state.matches?.has(node.id) === true)
  );
};

const rank = (state: CanvasState, node: LayoutNode, strong: boolean): number => {
  const order = [
    node.id === state.selected,
    state.trail.includes(node.id),
    state.cited.has(node.id),
    strong,
  ].indexOf(true);
  return order === -1 ? 4 : order;
};

const labelItem = (state: CanvasState, node: LayoutNode, scene: LabelScene): LabelItem | null => {
  const context = state.context;
  const pen = { context, palette: state.palette };
  const { k, x, y } = state.transform;
  const sx = (node.x ?? 0) * k + x;
  const sy = (node.y ?? 0) * k + y;
  if (offScreen(state, sx, sy)) return null;
  const label = state.labels.get(node.id);
  if (label === undefined) return null;
  const { focused } = scene;
  const strong = isStrong(state, node, scene);
  const base = nodeAlpha(state, node);
  const textAlpha = Math.max(scene.fade, liftOf(strong, focused, state.dim)) * base;
  const showText = textAlpha >= 0.02 && (strong || base >= GHOST);
  const call = strong || base >= GHOST ? label.call : null;
  if (!showText && call === null) return null;
  const font = node.kind === "note" ? NOTE_FONT : SOURCE_FONT;
  const lines = showText ? state.text.lines(node.id, label.text, font) : [];
  const callWidth = call === null ? 0 : state.text.callWidth(call);
  const width = Math.max(callWidth, showText ? state.text.textWidth(node.id, lines, font) : 0);
  const callSpace = call === null ? 0 : CALL_HEIGHT + 3;
  const height = callSpace + lines.length * LINE_HEIGHT;
  const top = labelTop(
    { sx, sy, radius: node.radius * k, mayFlip: node.id === state.selected },
    { width, height },
    { keepClear: state.keepClear, taken: scene.taken, width: state.width, height: state.height },
  );
  const bottom = top + height;
  const cx = labelCenter({ sx, width, top, bottom }, state.keepClear, state.width);
  const box: Box = { left: cx - width / 2 - 2, right: cx + width / 2 + 2, top, bottom };
  return {
    rank: rank(state, node, strong),
    box,
    draw: () => {
      if (call !== null) {
        context.globalAlpha = base;
        drawCallLabel(pen, call, {
          cx,
          top,
          height: CALL_HEIGHT,
          font: CALL_FONT,
        });
      }
      if (!showText) return;
      context.globalAlpha = textAlpha;
      drawLabelLines(pen, node, { lines, cx, top: top + callSpace, strong });
    },
  };
};

const drawLabels = (state: CanvasState, tabs: ReadonlyArray<StopTab>): void => {
  const context = state.context;
  context.setTransform(state.ratio, 0, 0, state.ratio, 0, 0);
  context.textAlign = "center";
  context.textBaseline = "top";
  context.lineJoin = "round";

  const scene: LabelScene = {
    fade: labelAlpha(state.transform.k),
    focused: state.focus !== null && state.dim > 0,
    showMatches: state.matches !== null && state.matches.size <= 40,
    taken: [...state.keepClear, ...tabs.map((tab) => tab.box)],
  };
  const open = state.byId.get(state.selected ?? "");
  const ring = open === undefined ? 0 : open.radius * state.transform.k + 8;
  const [ox, oy] = open === undefined ? [0, 0] : state.transform.apply([open.x ?? 0, open.y ?? 0]);
  const placed: Array<Box> = [...scene.taken];
  if (open !== undefined) {
    placed.push({ left: ox - ring, right: ox + ring, top: oy - ring, bottom: oy + ring });
  }
  const items: Array<LabelItem> = [];
  for (const node of state.nodes) {
    const item = labelItem(state, node, scene);
    if (item !== null) items.push(item);
  }
  placeLabels(items, placed, state.height);
};

export const drawScene = (state: CanvasState): void => {
  const context = state.context;
  const palette = state.palette;
  const pen = { context, palette };
  const { k, x, y } = state.transform;
  const ratio = state.ratio;

  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.globalAlpha = 1;
  context.fillStyle = palette.ground;
  context.fillRect(0, 0, state.width, state.height);

  context.setTransform(ratio * k, 0, 0, ratio * k, ratio * x, ratio * y);

  const focused = state.focus !== null && state.dim > 0;
  drawLinks(state, focused);
  drawTrail(state);
  drawNodes(state, focused);

  drawDraft(pen, state.byId, { draft: state.draft, zoom: k });
  state.context.setTransform(state.ratio, 0, 0, state.ratio, 0, 0);
  const tabs = stopTabs(state);
  drawLabels(state, tabs);
  drawStopTabs(pen, tabs, STOP_LOOK);
};
