import {
  type GraphNode,
  inRouteOrder,
  type Reading,
  type ReadingList,
  type Source,
} from "@glose/contracts";

export type StopState = "done" | "here" | "at" | "new";

export interface Stop {
  readonly reading: Reading;
  readonly source: Source | undefined;
  readonly notes: ReadonlyArray<GraphNode>;
  readonly state: StopState;
}

const stateOf = (source: Source | undefined): Exclude<StopState, "here"> => {
  if (source === undefined) return "new";
  if (source.readingStep !== "read") return "done";
  return source.readingPlace === null ? "new" : "at";
};

export const routeOf = (
  list: Pick<ReadingList, "readings">,
  sources: ReadonlyArray<Source>,
  nodes: ReadonlyArray<GraphNode>,
): ReadonlyArray<Stop> => {
  const stops = inRouteOrder(list.readings).map((reading): Stop => {
    const source = sources.find((other) => other.id === reading.source);
    return {
      reading,
      source,
      notes: nodes.filter((node) => node.kind === "note" && node.sourceId === reading.source),
      state: stateOf(source),
    };
  });
  const reading = stops.findIndex((stop) => stop.state === "at");
  const here = reading >= 0 ? reading : stops.findIndex((stop) => stop.state === "new");
  return stops.map((stop, index) => (index === here ? { ...stop, state: "here" } : stop));
};

export const minutesOf = (stops: ReadonlyArray<Stop>) => ({
  total: stops.reduce((sum, stop) => sum + stop.reading.minutes, 0),
  read: stops
    .filter((stop) => stop.state === "done")
    .reduce((sum, stop) => sum + stop.reading.minutes, 0),
});
