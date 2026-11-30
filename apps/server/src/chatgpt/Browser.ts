import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { constVoid } from "effect/Function";
import * as NodeChildProcess from "node:child_process";

const opener = (url: string): readonly [string, ReadonlyArray<string>] => {
  if (process.platform === "darwin") return ["open", [url]];
  if (process.platform === "win32") return ["explorer.exe", [url]];
  return ["xdg-open", [url]];
};

export const Browser = Context.Reference<{ readonly open: (url: string) => Effect.Effect<void> }>(
  "glose/chatgpt/Browser",
  {
    defaultValue: () => ({
      open: (url) =>
        Effect.sync(() => {
          const [command, args] = opener(url);
          const child = NodeChildProcess.spawn(command, args, { detached: true, stdio: "ignore" });
          child.on("error", constVoid);
          child.unref();
        }),
    }),
  },
);
