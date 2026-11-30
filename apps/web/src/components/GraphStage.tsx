import type { GraphView } from "@glose/contracts";
import { Maximize, Minus, Plus } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import type { DraftMark } from "../graph/canvasDraft.ts";
import { GraphCanvas, type GraphCanvasEvents, type NodeLabel } from "../graph/GraphCanvas.ts";
import { useT } from "../i18n/I18n.tsx";

const NO_IDS: ReadonlyArray<string> = [];

interface GraphStageProps {
  readonly view: GraphView;
  readonly labels: ReadonlyMap<string, NodeLabel>;
  readonly selectedId: string | null;
  readonly matches: ReadonlySet<string> | null;
  readonly events: GraphCanvasEvents;
  readonly canvas: GraphCanvas | null;
  readonly onCanvas: (canvas: GraphCanvas | null) => void;
  readonly covered?: boolean;
  readonly trail?: ReadonlyArray<string>;
  readonly cited?: ReadonlyArray<string>;
  readonly home?: ReadonlyArray<string> | null;
  readonly draft?: DraftMark | null;
  readonly insetTop?: number;
  readonly insetLeft?: number;
  readonly fitLabel?: string;
  readonly onFit?: () => void;
  readonly label?: string;
  readonly className?: string;
  readonly children?: ReactNode;
}

const useCanvasLife = (onCanvas: (canvas: GraphCanvas | null) => void) => {
  const element = useRef<HTMLCanvasElement>(null);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the canvas is an imperative renderer that owns DOM listeners and an animation loop; it lives exactly as long as this element.
  useEffect(() => {
    if (element.current === null) return undefined;
    const instance = new GraphCanvas(element.current);
    onCanvas(instance);
    return () => {
      instance.destroy();
      onCanvas(null);
    };
  }, [onCanvas]);
  return element;
};

const useCanvasData = ({
  canvas,
  events,
  view,
  labels,
  selectedId,
  matches,
  trail = NO_IDS,
  cited = NO_IDS,
  home = null,
  draft = null,
  insetTop = 0,
  insetLeft = 0,
}: GraphStageProps) => {
  const opened = useRef(false);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- pushes React's data into the imperative canvas; it keeps node positions across updates.
  useEffect(() => {
    if (canvas === null) return;
    canvas.setEvents(events);
    canvas.setData(view, labels);
    canvas.setSelected(selectedId);
    canvas.setMatches(matches);
    canvas.setTrail(trail);
    canvas.setCited(cited);
    canvas.setDraft(draft);
    canvas.setInsets(insetTop, insetLeft);
    if (!opened.current) {
      if (selectedId !== null) canvas.centerOn(selectedId);
      else if (home !== null) canvas.setHome(home);
    }
    opened.current = true;
  }, [
    canvas,
    events,
    view,
    labels,
    selectedId,
    matches,
    trail,
    cited,
    home,
    draft,
    insetTop,
    insetLeft,
  ]);
};

const keepClearOf = (host: HTMLDivElement) => {
  const origin = host.getBoundingClientRect();
  return Array.from(host.querySelectorAll(".graph__controls, [data-keep-clear]"), (element) => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left - origin.left - 4,
      top: rect.top - origin.top - 4,
      right: rect.right - origin.left + 4,
      bottom: rect.bottom - origin.top + 4,
    };
  });
};

const useKeepClear = (canvas: GraphCanvas | null) => {
  const stage = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- layout, not state: labels keep clear of the controls laid over the canvas, which move as the stage resizes.
  useEffect(() => {
    const host = stage.current;
    if (canvas === null || host === null) return undefined;
    const measure = () => {
      canvas.setKeepClear(keepClearOf(host));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    for (const child of host.querySelectorAll("[data-keep-clear]")) observer.observe(child);
    return () => observer.disconnect();
  }, [canvas]);
  return stage;
};

export function GraphStage(props: GraphStageProps) {
  const {
    view,
    canvas,
    onCanvas,
    covered = false,
    fitLabel,
    onFit,
    label,
    className = "graph__stage",
    children,
  } = props;
  const t = useT();
  const element = useCanvasLife(onCanvas);
  useCanvasData(props);
  const stage = useKeepClear(canvas);
  const notes = view.nodes.length;
  return (
    <div ref={stage} className={className} inert={covered}>
      <canvas
        ref={element}
        className="graph__canvas"
        tabIndex={0}
        role="img"
        aria-label={label ?? t.graph.canvasLabel(notes, view.links.length)}
      />
      <GraphControls canvas={canvas} fitLabel={fitLabel} onFit={onFit} />
      {children}
    </div>
  );
}

function GraphControls({
  canvas,
  fitLabel,
  onFit,
}: {
  readonly canvas: GraphCanvas | null;
  readonly fitLabel: string | undefined;
  readonly onFit: (() => void) | undefined;
}) {
  const t = useT();
  return (
    <div className="graph__controls">
      <button
        type="button"
        className="button graph__control"
        aria-label={t.graph.zoomIn}
        title={t.graph.zoomIn}
        onClick={() => canvas?.zoomBy(1.5)}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="button graph__control"
        aria-label={t.graph.zoomOut}
        title={t.graph.zoomOut}
        onClick={() => canvas?.zoomBy(1 / 1.5)}
      >
        <Minus size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="button graph__control"
        aria-label={fitLabel ?? t.graph.fit}
        title={fitLabel ?? t.graph.fit}
        onClick={() => (onFit === undefined ? canvas?.fit() : onFit())}
      >
        <Maximize size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
