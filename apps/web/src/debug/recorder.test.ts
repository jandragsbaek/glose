import { DEBUG_EVENTS_KEPT } from "@glose/contracts";
import { assert, describe, it } from "@effect/vitest";

import { record, recordLocation, recordedEvents, setRecording } from "./recorder.ts";

const details = () => recordedEvents().map((event) => `${event.kind} ${event.detail}`);

describe("recorder", () => {
  it("keeps only the last events, and forgets them all when debug mode turns off", () => {
    setRecording(true);
    for (let index = 0; index < DEBUG_EVENTS_KEPT + 5; index += 1) record("click", `${index}`);
    assert.strictEqual(recordedEvents().length, DEBUG_EVENTS_KEPT);
    assert.strictEqual(recordedEvents()[0]?.detail, "5");

    setRecording(false);
    record("click", "while off");
    assert.deepStrictEqual(recordedEvents(), []);
  });

  it("tells a Settings page from a new page", () => {
    setRecording(true);
    recordLocation({ pathname: "/sources", searchStr: "", search: {} });
    recordLocation({
      pathname: "/sources",
      searchStr: "?settings=debug",
      search: { settings: "debug" },
    });
    recordLocation({
      pathname: "/sources",
      searchStr: "?settings=debug",
      search: { settings: "debug" },
    });
    recordLocation({ pathname: "/sources", searchStr: "", search: {} });
    recordLocation({ pathname: "/graph", searchStr: "", search: {} });

    assert.deepStrictEqual(details(), [
      "navigation /sources",
      "settings page debug",
      "settings closed",
      "navigation /graph",
    ]);
    setRecording(false);
  });
});
