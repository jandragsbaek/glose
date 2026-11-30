import type { DesktopBridge, UpdatesStatus } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Atom from "effect/reactivity/Atom";
import * as Stream from "effect/Stream";

declare global {
  interface Window {
    readonly gloseDesktop?: DesktopBridge;
  }
}

export const desktopUpdates = (): DesktopBridge["updates"] | undefined =>
  window.gloseDesktop?.updates;

interface Heard {
  changed: boolean;
}

const watchStatus = (
  updates: DesktopBridge["updates"],
  queue: Queue.Enqueue<UpdatesStatus>,
  heard: Heard,
) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      updates.watch((status) => {
        heard.changed = true;
        Queue.offerUnsafe(queue, status);
      }),
    ),
    (stop) => Effect.sync(stop),
  );

export const updatesStatusAtom = Atom.make(
  Stream.callback<UpdatesStatus>((queue) =>
    Effect.gen(function* () {
      const updates = desktopUpdates();
      if (updates === undefined) return yield* Effect.never;
      const heard: Heard = { changed: false };
      yield* watchStatus(updates, queue, heard);
      const status = yield* Effect.promise(() => updates.status());
      if (!heard.changed) Queue.offerUnsafe(queue, status);
      return yield* Effect.never;
    }),
  ),
).pipe(Atom.keepAlive);
