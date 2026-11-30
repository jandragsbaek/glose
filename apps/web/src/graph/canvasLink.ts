import type { LayoutLink } from "./layout.ts";

export interface LinkLook {
  readonly alpha: number;
  readonly color: string;
  readonly width: number;
}

export const strokeLinks = (
  context: CanvasRenderingContext2D,
  links: ReadonlyArray<LayoutLink>,
  look: LinkLook,
): void => {
  context.lineWidth = look.width;
  context.strokeStyle = look.color;
  context.globalAlpha = look.alpha;
  context.beginPath();
  for (const link of links) {
    context.moveTo(link.source.x ?? 0, link.source.y ?? 0);
    context.lineTo(link.target.x ?? 0, link.target.y ?? 0);
  }
  context.stroke();
};
