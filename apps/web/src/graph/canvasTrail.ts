import { type Box, overlaps, stopBox } from "./canvasGeometry.ts";
import type { Pen } from "./canvasPalette.ts";

export const STOP_HEIGHT = 17;

export const drawTrailLine = (
  context: CanvasRenderingContext2D,
  points: ReadonlyArray<readonly [number, number]>,
  { lineWidth, color }: { readonly lineWidth: number; readonly color: string },
): void => {
  if (points.length < 2) return;
  context.globalAlpha = 0.85;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.stroke();
};

export interface StopTab {
  readonly box: Box;
  readonly number: number;
  readonly here: boolean;
}

export const drawStopTabs = (
  { context, palette }: Pen,
  tabs: ReadonlyArray<StopTab>,
  { height, font }: { readonly height: number; readonly font: string },
): void => {
  context.globalAlpha = 1;
  context.textAlign = "center";
  context.textBaseline = "top";
  context.font = font;
  for (const { box, number, here } of tabs) {
    const width = box.right - box.left;
    context.fillStyle = palette.paper;
    context.strokeStyle = palette.accent;
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(box.left, box.top, width, height - 1, 2);
    context.fill();
    context.stroke();
    context.fillStyle = palette.accent;
    context.fillText(String(number), box.left + width / 2, box.top + 2.5);
    if (here) {
      context.fillStyle = palette.gold;
      context.fillRect(box.left - 0.5, box.top + height + 1, width + 1, 2);
    }
  }
};

export const layoutStopTabs = (
  stops: ReadonlyArray<{
    readonly cx: number;
    readonly nodeTop: number;
    readonly width: number;
    readonly number: number;
    readonly here: boolean;
  }>,
  height: number,
  canvasHeight: number,
): ReadonlyArray<StopTab> => {
  const placed: Array<Box> = [];
  return stops.flatMap((stop) => {
    const first = stopBox(stop, height);
    const raised = (by: number): Box => ({
      ...first,
      top: first.top - by,
      bottom: first.bottom - by,
    });
    let by = 0;
    while (placed.some((other) => overlaps(other, raised(by)))) by += height + 2;
    const box = raised(by);
    if (box.top < 0 || box.bottom > canvasHeight) return [];
    placed.push(box);
    return [{ box, number: stop.number, here: stop.here }];
  });
};
