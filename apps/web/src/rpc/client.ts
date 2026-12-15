import { GloseRpcGroup, RPC_PATH } from "@glose/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as AtomRpc from "effect/reactivity/AtomRpc";
import * as RpcClient from "effect/rpc/RpcClient";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import type { RpcClientError } from "effect/rpc/RpcClientError";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as Stream from "effect/Stream";

import { record } from "../debug/recorder.ts";
import { linearNdjson } from "./ndjson.ts";

const LONGEST_RESPONSE_LINE = 256 * 1024 * 1024;

type Flat = RpcClient.RpcClient.Flat<RpcGroup.Rpcs<typeof GloseRpcGroup>, RpcClientError>;

const defectName = (defect: unknown) => {
  if (!(defect instanceof Error)) return typeof defect;
  const frame = (defect.stack ?? "").split("\n").find((line) => /^\s+at /u.test(line));
  return frame === undefined ? defect.name : `${defect.name}\n${frame}`;
};

const tagOf = (error: unknown) =>
  typeof error === "object" && error !== null && "_tag" in error && typeof error._tag === "string"
    ? error._tag
    : typeof error;

const noteFailure = (method: string) => (cause: Cause.Cause<unknown>) =>
  Effect.sync(() => {
    if (Cause.hasInterruptsOnly(cause)) return;
    const failed = Cause.findErrorOption(cause);
    record(
      "rpc",
      failed._tag === "Some"
        ? `${method} failed: ${tagOf(failed.value)}`
        : `${method} crashed: ${defectName(Cause.squash(cause))}`,
    );
  });

const watchFailures =
  (client: Flat) =>
  (...args: Parameters<Flat>): unknown => {
    const result: unknown = Reflect.apply(client, undefined, args);
    const [method] = args;
    if (Stream.isStream(result)) return result.pipe(Stream.tapCause(noteFailure(method)));
    if (Effect.isEffect(result)) return result.pipe(Effect.tapCause(noteFailure(method)));
    return result;
  };

export class GloseClient extends AtomRpc.Service<GloseClient>()("GloseClient", {
  group: GloseRpcGroup,
  makeEffect: RpcClient.make(GloseRpcGroup, { flatten: true }).pipe(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the wrapper returns what the client returns, for every method; TypeScript cannot follow the generic signature.
    Effect.map((client) => watchFailures(client) as Flat),
  ),
  protocol: RpcClient.layerProtocolHttp({
    url: new URL(RPC_PATH, window.location.origin).toString(),
  }).pipe(
    Layer.provide([
      FetchHttpClient.layer,
      Layer.succeed(RpcSerialization.RpcSerialization)(linearNdjson(LONGEST_RESPONSE_LINE)),
    ]),
  ),
}) {}
