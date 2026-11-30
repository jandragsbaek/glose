import { type Box, labelCenter, overlaps, wrapWords } from "./canvasGeometry.ts";
import type { Pen } from "./canvasPalette.ts";
import { STOP_HEIGHT } from "./canvasTrail.ts";
import type { LayoutNode } from "./layout.ts";

export const NOTE_FONT = '500 12px "Public Sans", system-ui, sans-serif';
export const SOURCE_FONT = '600 12.5px "Public Sans", system-ui, sans-serif';
export const CALL_FONT = '700 11px "Courier Prime", ui-monospace, monospace';
export const LABEL_WIDTH = 170;
export const LINE_HEIGHT = 15;

export interface LabelScene {
  readonly fade: number;
  readonly focused: boolean;
  readonly showMatches: boolean;
  readonly taken: ReadonlyArray<Box>;
}

export interface LabelItem {
  readonly rank: number;
  readonly box: Box;
  readonly draw: () => void;
}

export interface LabelLines {
  readonly lines: ReadonlyArray<string>;
  readonly cx: number;
  readonly top: number;
  readonly strong: boolean;
}

export const liftOf = (strong: boolean, focused: boolean, dim: number): number => {
  if (!strong) return 0;
  return focused ? dim : 1;
};

export class LabelText {
  readonly #context: CanvasRenderingContext2D;
  readonly #wrapped = new Map<string, ReadonlyArray<string>>();
  readonly #widths = new Map<string, number>();

  constructor(context: CanvasRenderingContext2D) {
    this.#context = context;
  }

  forget(): void {
    this.#wrapped.clear();
    this.#widths.clear();
  }

  callWidth(call: string): number {
    this.#context.font = CALL_FONT;
    return this.#context.measureText(call).width + 12;
  }

  textWidth(id: string, lines: ReadonlyArray<string>, font: string): number {
    const cached = this.#widths.get(id);
    if (cached !== undefined) return cached;
    this.#context.font = font;
    const width = Math.max(0, ...lines.map((line) => this.#context.measureText(line).width));
    this.#widths.set(id, width);
    return width;
  }

  lines(id: string, text: string, font: string): ReadonlyArray<string> {
    const cached = this.#wrapped.get(id);
    if (cached !== undefined) return cached;
    this.#context.font = font;
    const lines = wrapWords(text, LABEL_WIDTH, (line) => this.#context.measureText(line).width);
    this.#wrapped.set(id, lines);
    return lines;
  }
}

export const drawLabelLines = (
  { context, palette }: Pen,
  node: LayoutNode,
  { lines, cx, top, strong }: LabelLines,
): void => {
  context.font = node.kind === "note" ? NOTE_FONT : SOURCE_FONT;
  context.strokeStyle = palette.ground;
  context.lineWidth = 3;
  context.fillStyle = strong || node.kind !== "note" ? palette.ink : palette.mute;
  lines.forEach((line, index) => {
    context.strokeText(line, cx, top + index * LINE_HEIGHT);
    context.fillText(line, cx, top + index * LINE_HEIGHT);
  });
};

export const placeLabels = (
  items: Array<LabelItem>,
  placed: Array<Box>,
  canvasHeight: number,
): void => {
  items.sort((a, b) => a.rank - b.rank);
  for (const item of items) {
    const offCanvas = item.box.top < 0 || item.box.bottom > canvasHeight - 2;
    if (item.rank > 0 && (offCanvas || placed.some((other) => overlaps(other, item.box)))) {
      continue;
    }
    placed.push(item.box);
    item.draw();
  }
};

export interface LabelAnchor {
  readonly sx: number;
  readonly sy: number;
  readonly radius: number;
  readonly mayFlip: boolean;
}

export interface LabelRoom {
  readonly keepClear: ReadonlyArray<Box>;
  readonly taken: ReadonlyArray<Box>;
  readonly width: number;
  readonly height: number;
}

export const labelTop = (
  anchor: LabelAnchor,
  size: { readonly width: number; readonly height: number },
  room: LabelRoom,
): number => {
  const { sx, sy, radius } = anchor;
  const { width, height } = size;
  const fits = (at: number) => {
    const cx = labelCenter({ sx, width, top: at, bottom: at + height }, room.keepClear, room.width);
    const box = { left: cx - width / 2, right: cx + width / 2, top: at, bottom: at + height };
    return at + height <= room.height - 2 && !room.taken.some((other) => overlaps(other, box));
  };
  const below = sy + radius + 4;
  const above = Math.max(2, sy - radius - 16 - STOP_HEIGHT - height);
  return anchor.mayFlip && !fits(below) && fits(above) ? above : below;
};
