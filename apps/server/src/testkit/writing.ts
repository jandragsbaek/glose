import * as NodeServices from "@effect/platform-node/NodeServices";
import type { WritingProjectFields } from "@glose/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as Server from "../server.ts";
import * as Settings from "../settings/Settings.ts";
import { writeCredentials } from "./credentials.ts";
import { makeDirs } from "./services.ts";
import { makeFakeOpenAi } from "./openai.ts";

const NEWPORT = [
  "---",
  "glose: source",
  "author-family: Newport",
  "author-given: Cal",
  "title: Deep Work",
  "first-published: 2016",
  "publisher: Grand Central Publishing",
  "---",
  "",
].join("\n");

export const NOTE = "Busyness is a proxy for productivity";

export const POST: WritingProjectFields = {
  title: "A busy day is not a productive day",
  type: "blog-post",
  language: "en",
  referenceForm: "footnotes",
  citationStyle: "chicago",
  body: `Newport has a name for this.[[${NOTE}]]{p. 64}`,
  tries: [],
};

const signIn = (dirs: { readonly dataDir: string }) =>
  writeCredentials(dirs, {
    hostId: "urn:uuid:host-1",
    active: "user-1",
    accounts: [
      {
        subject: "user-1",
        email: "writer@example.com",
        clientId: "oaiapp_1",
        tokens: {
          idToken: "id-1",
          accessToken: "access-1",
          refreshToken: "refresh-1",
          expiresAt: 4_000_000_000_000,
          scopes: ["chatgpt.tokens.use.direct"],
        },
        planNoticeSeen: true,
      },
    ],
  });

export const setUp = (signedIn = false) =>
  Effect.gen(function* () {
    const dirs = yield* makeDirs;
    if (signedIn) yield* signIn(dirs);
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const fake = yield* makeFakeOpenAi;
    const vaultFolder = path.join(dirs.homeDir, "Glose");
    const site = path.join(dirs.homeDir, "blog");
    yield* fs.makeDirectory(path.join(site, "src"), { recursive: true });
    const layer = Server.layerApp.pipe(
      Layer.provide(fake.layer),
      Layer.provide(NodeServices.layer),
      Layer.provide(ServerConfig.layerTest(dirs)),
    );
    yield* Effect.gen(function* () {
      yield* (yield* Settings.Settings).completeSetup({
        language: "en",
        vaultFolder,
        action: "create",
      });
      yield* fs.writeFileString(path.join(vaultFolder, "Newport 2016 Deep Work.md"), NEWPORT);
      yield* fs.writeFileString(
        path.join(vaultFolder, `${NOTE}.md`),
        `---\nglose: note\nsource: "[[Newport 2016 Deep Work]]"\npage: "64"\n---\n\nBusyness stands in for productivity.\n`,
      );
    }).pipe(Effect.provide(layer));
    return { dirs, fake, vaultFolder, site, layer };
  });
