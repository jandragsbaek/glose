import type { Point, PointState, Session, SessionNotFound } from "@glose/contracts";
import type * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { InputItem } from "./agent.ts";
import { mapPoint, pointsOf } from "./sessionEntries.ts";
import type { VaultError } from "./sessionRecord.ts";

export interface Live {
  readonly view: SubscriptionRef.SubscriptionRef<Session>;
  items: ReadonlyArray<InputItem>;
  decisions: Array<string>;
}

export type Load = (id: string) => Effect.Effect<Live, SessionNotFound | VaultError>;

export const patch = (session: Live, change: (view: Session) => Session) =>
  SubscriptionRef.update(session.view, change);

export const addPoints = (session: Live, added: ReadonlyArray<Omit<Point, "id">>) =>
  SubscriptionRef.modify(session.view, (view) => {
    const before = pointsOf(view.entries).length;
    const points = added.map((point, index): Point => ({
      ...point,
      id: `p${before + index + 1}`,
    }));
    return [points, { ...view, entries: [...view.entries, { _tag: "Points" as const, points }] }];
  });

interface NumberedChange {
  readonly number: number;
  readonly states: ReadonlyArray<PointState>;
  readonly change: (point: Point) => Point;
}

export const changeNumbered = (session: Live, { number, states, change }: NumberedChange) =>
  SubscriptionRef.modify(session.view, (view) => {
    const point = pointsOf(view.entries).find((other) => other.id === `p${number}`);
    if (point === undefined || !states.includes(point.state)) return [false, view];
    return [true, { ...view, entries: mapPoint(view.entries, point.id, change) }];
  });
