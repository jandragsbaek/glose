import type { LayoutNode } from "./layout.ts";
import type { Pen } from "./canvasPalette.ts";

export interface NodeLook {
  readonly lit: boolean;
  readonly holdsAiText: boolean;
  readonly zoom: number;
}

export const namedAlways = (node: LayoutNode, selected: string | null): boolean =>
  node.kind === "person" || node.id === selected;

const RING = { resting: 1.75, lit: 2.5 } as const;

export const drawNode = ({ context, palette }: Pen, node: LayoutNode, look: NodeLook): void => {
  const x = node.x ?? 0;
  const y = node.y ?? 0;
  context.beginPath();
  if (!look.holdsAiText) {
    context.fillStyle = look.lit ? palette.accent : palette.mute;
    context.arc(x, y, node.radius, 0, Math.PI * 2);
    context.fill();
    if (node.kind === "person") {
      drawMedallion(context, node, { zoom: look.zoom, color: palette.paper });
    }
    return;
  }
  const ring = Math.min((look.lit ? RING.lit : RING.resting) / look.zoom, node.radius * 0.6);
  context.fillStyle = palette.rubricWash;
  context.strokeStyle = palette.rubric;
  context.lineWidth = ring;
  context.arc(x, y, node.radius - ring / 2, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  if (node.kind === "person") {
    drawMedallion(context, node, { zoom: look.zoom, color: palette.rubric });
  }
};

const drawMedallion = (
  context: CanvasRenderingContext2D,
  node: LayoutNode,
  { zoom, color }: { readonly zoom: number; readonly color: string },
): void => {
  context.beginPath();
  context.strokeStyle = color;
  context.lineWidth = Math.min(1.5 / zoom, node.radius * 0.18);
  context.arc(node.x ?? 0, node.y ?? 0, node.radius * 0.58, 0, Math.PI * 2);
  context.stroke();
};

export const drawCallLabel = (
  { context, palette }: Pen,
  call: string,
  at: { readonly cx: number; readonly top: number; readonly height: number; readonly font: string },
): void => {
  context.font = at.font;
  const width = context.measureText(call).width + 12;
  const left = Math.round(at.cx - width / 2) + 0.5;
  context.fillStyle = palette.paper;
  context.strokeStyle = palette.ink;
  context.lineWidth = 1;
  context.beginPath();
  context.roundRect(left, Math.round(at.top) + 0.5, Math.round(width), at.height - 1, 2);
  context.fill();
  context.stroke();
  context.fillStyle = palette.ink;
  context.fillText(call, at.cx, Math.round(at.top) + 3);
};
