import { useEffect, useRef, useState } from "react";

const PLAYER_ORIGIN = "https://www.youtube-nocookie.com";
const READY_TIMEOUT = 15_000;
const LISTEN_EVERY = 250;
const PLAYING = 1;
const BUFFERING = 3;
const NOT_EMBEDDABLE = new Set([101, 150]);

export type PlayerState = "loading" | "ready" | "offline" | "blocked" | "failed";

export interface Player {
  readonly frame: (node: HTMLIFrameElement | null) => void;
  readonly src: string | null;
  readonly state: PlayerState;
  readonly time: number;
  readonly now: () => number | null;
  readonly play: (seconds: number) => void;
  readonly toggle: () => void;
}

export const embedAddress = (
  videoId: string,
  { start, language }: { readonly start: number; readonly language: string },
  origin: string,
): string => {
  const params = new URLSearchParams({
    enablejsapi: "1",
    origin,
    start: String(Math.max(0, Math.floor(start))),
    rel: "0",
    playsinline: "1",
    hl: language,
  });
  return `${PLAYER_ORIGIN}/embed/${videoId}?${params.toString()}`;
};

interface Clock {
  readonly time: number;
  readonly at: number;
  readonly playing: boolean;
}

const numberOr = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

interface PlayerRefs {
  readonly clock: { current: Clock };
  readonly ready: { current: boolean };
  readonly going: { current: boolean };
  readonly pending: { current: number | null };
}

interface PlayerSetters {
  readonly setState: (state: PlayerState) => void;
  readonly setTime: (time: number) => void;
}

interface Heard {
  readonly playerState: unknown;
  readonly currentTime: unknown;
}

type Post = (message: Record<string, unknown>) => void;

const hearPlayer = (refs: PlayerRefs, setTime: (time: number) => void, info: Heard) => {
  const { playerState } = info;
  const now = numberOr(info.currentTime, refs.clock.current.time);
  const moving =
    typeof playerState === "number" ? playerState === PLAYING : refs.clock.current.playing;
  refs.clock.current = { time: now, at: performance.now(), playing: moving };
  setTime(now);
  if (typeof playerState === "number") {
    refs.going.current = playerState === PLAYING || playerState === BUFFERING;
  }
};

const heardOf = (info: object): Heard => ({
  playerState: "playerState" in info ? info.playerState : undefined,
  currentTime: "currentTime" in info ? info.currentTime : undefined,
});

const parsedOf = (data: unknown): unknown => {
  if (typeof data !== "string") return data;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
};

const answerReady = (refs: PlayerRefs, post: Post, listen: number) => {
  refs.ready.current = true;
  window.clearInterval(listen);
  for (const listened of ["onReady", "onStateChange", "onError"]) {
    post({ event: "command", func: "addEventListener", args: [listened] });
  }
  const asked = refs.pending.current;
  refs.pending.current = null;
  if (asked !== null) {
    post({ event: "command", func: "seekTo", args: [asked, true] });
    post({ event: "command", func: "playVideo", args: [] });
  }
};

const listenToPlayer = (node: HTMLIFrameElement, refs: PlayerRefs, set: PlayerSetters) => {
  refs.ready.current = false;
  const post: Post = (message) =>
    node.contentWindow?.postMessage(
      JSON.stringify({ ...message, id: 1, channel: "widget" }),
      PLAYER_ORIGIN,
    );
  const listen = window.setInterval(() => post({ event: "listening" }), LISTEN_EVERY);
  const giveUp = window.setTimeout(() => {
    if (!refs.ready.current) set.setState("offline");
  }, READY_TIMEOUT);
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== PLAYER_ORIGIN || event.source !== node.contentWindow) return;
    const message = parsedOf(event.data);
    if (typeof message !== "object" || message === null) return;
    const { event: name, info } = message as { event?: unknown; info?: unknown };
    if ((name === "initialDelivery" || name === "onReady") && !refs.ready.current) {
      answerReady(refs, post, listen);
      set.setState("ready");
    }
    if (name === "onError") {
      refs.clock.current = { ...refs.clock.current, playing: false };
      refs.going.current = false;
      set.setState(NOT_EMBEDDABLE.has(numberOr(info, 0)) ? "blocked" : "failed");
      return;
    }
    if (name === "onStateChange" && typeof info === "number") {
      hearPlayer(refs, set.setTime, { playerState: info, currentTime: undefined });
      return;
    }
    if (typeof info === "object" && info !== null) hearPlayer(refs, set.setTime, heardOf(info));
  };
  window.addEventListener("message", onMessage);
  return () => {
    window.removeEventListener("message", onMessage);
    window.clearInterval(listen);
    window.clearTimeout(giveUp);
  };
};

export function useYouTubePlayer(videoId: string | null, start: number, language: string): Player {
  const [node, setNode] = useState<HTMLIFrameElement | null>(null);
  const [state, setState] = useState<PlayerState>("loading");
  const [time, setTime] = useState(start);
  const clock = useRef<Clock>({ time: start, at: 0, playing: false });
  const ready = useRef(false);
  const going = useRef(false);
  const pending = useRef<number | null>(null);
  const [shown, setShown] = useState({ language, start });
  if (shown.language !== language) {
    setShown({ language, start: time });
    setState("loading");
  }
  const src = videoId === null ? null : embedAddress(videoId, shown, window.location.origin);

  const send = (func: string, args: ReadonlyArray<unknown> = []) =>
    node?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args, id: 1, channel: "widget" }),
      PLAYER_ORIGIN,
    );

  // oxlint-disable-next-line jandragsbaek/no-unreasoned-state-sync -- the player is another page: Glose hears it through window messages and asks it to talk until it answers.
  useEffect(() => {
    if (node === null || src === null) return undefined;
    return listenToPlayer(node, { clock, ready, going, pending }, { setState, setTime });
  }, [node, src]);

  const now = () => {
    if (!ready.current) return null;
    const { time: at, at: heard, playing: moving } = clock.current;
    return moving ? at + (performance.now() - heard) / 1000 : at;
  };

  return {
    frame: setNode,
    src,
    state,
    time,
    now,
    play: (seconds) => {
      if (!ready.current) {
        pending.current = seconds;
        return;
      }
      send("seekTo", [seconds, true]);
      send("playVideo");
      clock.current = { time: seconds, at: performance.now(), playing: true };
      going.current = true;
      setTime(seconds);
    },
    toggle: () => {
      if (!ready.current) return;
      send(going.current ? "pauseVideo" : "playVideo");
    },
  };
}
