import { GloseRpcGroup, HEALTH_PATH, RPC_METHODS, RPC_PATH } from "@glose/contracts";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpServer from "effect/http/HttpServer";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as NodeFS from "node:fs";

import * as ServerConfig from "./config.ts";
import * as ServerInfo from "./info/ServerInfo.ts";
import * as Server from "./server.ts";
import { report } from "./testkit/debugReport.ts";
import { layerServices, makeDirs } from "./testkit/services.ts";
import { unzip } from "./testkit/zip.ts";

const layerServer = Layer.unwrap(
  Effect.map(makeDirs, (dirs) =>
    Server.layerServe.pipe(
      Layer.provide(Layer.succeed(ServerInfo.ServerInfo, ServerInfo.make("1.2.3"))),
      Layer.provide(layerServices(dirs)),
      Layer.provide(ServerConfig.layerTest(dirs)),
      Layer.provideMerge(NodeHttpServer.layerTest),
    ),
  ),
).pipe(Layer.provide(NodeServices.layer));

const layerClient = Layer.unwrap(
  Effect.gen(function* () {
    const server = yield* HttpServer.HttpServer;
    const origin = HttpServer.formatAddress(server.address);
    return RpcClient.layerProtocolHttp({ url: new URL(RPC_PATH, origin).toString() });
  }),
).pipe(Layer.provide([FetchHttpClient.layer, RpcSerialization.layerNdjson]));

it.layer(layerClient.pipe(Layer.provideMerge(layerServer)))("server", (it) => {
  it.effect("answers server.info over RPC", () =>
    Effect.gen(function* () {
      const client = yield* RpcClient.make(GloseRpcGroup);
      assert.deepStrictEqual(yield* client[RPC_METHODS.serverInfo](), { version: "1.2.3" });
    }),
  );

  it.effect("sends a typed error when the Vault is not set up", () =>
    Effect.gen(function* () {
      const client = yield* RpcClient.make(GloseRpcGroup);
      const error = yield* client[RPC_METHODS.sourcesList]().pipe(Effect.flip);
      assert.strictEqual(error._tag, "VaultFolderNotSet");
    }),
  );

  it.effect("puts a failed RPC call in the next Debug report", () =>
    Effect.gen(function* () {
      const client = yield* RpcClient.make(GloseRpcGroup);
      yield* client[RPC_METHODS.sourcesList]().pipe(Effect.flip);
      const { file } = yield* client[RPC_METHODS.debugSaveReport](report("/nowhere"));
      const markdown = unzip(NodeFS.readFileSync(file)).get("report.md")?.toString("utf8") ?? "";
      assert.match(markdown, /server [\d:.]+ sources\.list VaultFolderNotSet/u);
    }),
  );

  it.effect("forgets server failures when debug mode is turned off", () =>
    Effect.gen(function* () {
      const client = yield* RpcClient.make(GloseRpcGroup);
      yield* client[RPC_METHODS.sourcesList]().pipe(Effect.flip);
      yield* client[RPC_METHODS.settingsSetDebugMode]({ on: false });
      yield* client[RPC_METHODS.sourcesList]().pipe(Effect.flip);
      yield* client[RPC_METHODS.settingsSetDebugMode]({ on: true });
      const { file } = yield* client[RPC_METHODS.debugSaveReport](report("/nowhere"));
      const markdown = unzip(NodeFS.readFileSync(file)).get("report.md")?.toString("utf8") ?? "";
      assert.notInclude(markdown, "VaultFolderNotSet");
    }),
  );

  it.effect("answers the health check the desktop app waits for", () =>
    Effect.gen(function* () {
      const response = yield* HttpClient.get(HEALTH_PATH);
      assert.strictEqual(response.status, 200);
    }),
  );
});
