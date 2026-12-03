import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as Settings from "../settings/Settings.ts";
import { POST, setUp } from "../testkit/writing.ts";
import { type SitePost, Website } from "../website/Website.ts";
import { make, Writing } from "./Writing.ts";

it.layer(NodeServices.layer)("Writing publications", (it) => {
  it.effect("publishes a Blog post into the Bridgetown site and asks before replacing it", () =>
    Effect.gen(function* () {
      const { site, layer } = yield* setUp();
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      yield* TestClock.setTime(new Date(2026, 10, 13, 9, 30).getTime());
      yield* Effect.gen(function* () {
        const writing = yield* Writing;
        const settings = yield* Settings.Settings;
        const post = yield* writing.create(POST);

        const notSet = yield* writing.publish({ id: post.id, replace: false }).pipe(Effect.flip);
        assert.strictEqual(notSet._tag, "SiteFolderNotSet");
        const notBridgetown = yield* settings
          .setSiteFolder(path.join(site, "src"))
          .pipe(Effect.flip);
        assert.deepStrictEqual(
          [notBridgetown._tag, "reason" in notBridgetown ? notBridgetown.reason : null],
          ["SiteFolderUnavailable", "not-bridgetown"],
        );
        yield* settings.setSiteFolder(site);

        const outcome = yield* writing.publish({ id: post.id, replace: false });
        const file = path.join(
          site,
          "src",
          "_posts",
          "2026-11-13-a-busy-day-is-not-a-productive-day.md",
        );
        const record = { date: "2026-11-13", file, url: null };
        assert.deepStrictEqual(outcome, { _tag: "Written", record });
        assert.strictEqual(
          yield* fs.readFileString(file),
          [
            "---",
            "layout: post",
            'title: "A busy day is not a productive day"',
            "date: 2026-11-13",
            "---",
            "",
            "Newport has a name for this.[^1]",
            "",
            "[^1]: Cal Newport, *Deep Work* (Grand Central Publishing, 2016), 64.",
            "",
          ].join("\n"),
        );
        assert.deepStrictEqual((yield* writing.get(post.id)).published, record);

        yield* TestClock.adjust("1 day");
        const exists = yield* writing.publish({ id: post.id, replace: false }).pipe(Effect.flip);
        assert.deepStrictEqual(
          [exists._tag, "file" in exists ? exists.file : null],
          ["PublicationExists", file],
        );
        assert.deepStrictEqual(yield* writing.publish({ id: post.id, replace: true }), outcome);
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.scoped),
  );

  it.effect(
    "marks a Blog post published elsewhere, keeps the mark and never writes a second post",
    () =>
      Effect.gen(function* () {
        const { vaultFolder, site, layer } = yield* setUp();
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        yield* Effect.gen(function* () {
          const writing = yield* Writing;
          yield* (yield* Settings.Settings).setSiteFolder(site);
          const post = yield* writing.create(POST);
          const file = path.join(vaultFolder, "Writing", `${post.id}.md`);
          const url = "https://example.com/2026/11/28/a-busy-day";

          const record = yield* writing.markPublished({ id: post.id, date: "2026-11-28", url });
          assert.deepStrictEqual(record, { date: "2026-11-28", file: null, url });
          const marked = yield* fs.readFileString(file);
          assert.include(marked, `published: 2026-11-28\npublished-url: ${url}\n`);
          assert.notInclude(marked, "published-file");

          const saved = yield* writing.save({ ...post, body: `${POST.body} More words.` });
          assert.deepStrictEqual(saved.published, record);

          const second = yield* writing.publish({ id: post.id, replace: true }).pipe(Effect.flip);
          assert.strictEqual(second._tag, "PublishedElsewhere");
          assert.isFalse(yield* fs.exists(path.join(site, "src", "_posts")));

          const cleared = yield* writing.clearPublished(post.id);
          assert.isNull(cleared.published);
          assert.notInclude(yield* fs.readFileString(file), "published");

          const outcome = yield* writing.publish({ id: post.id, replace: false });
          assert.strictEqual(outcome._tag, "Written");
          const written = outcome._tag === "Written" ? outcome.record : null;
          assert.deepStrictEqual((yield* writing.clearPublished(post.id)).published, written);
          const again = yield* writing
            .markPublished({ id: post.id, date: "2026-11-28", url: null })
            .pipe(Effect.flip);
          assert.deepStrictEqual(
            [again._tag, "file" in again ? again.file : null],
            ["PublicationExists", written?.file],
          );

          const assignment = yield* writing.create({
            ...POST,
            title: "An assignment",
            type: "assignment",
          });
          const notReady = yield* writing
            .markPublished({ id: assignment.id, date: "2026-11-28", url: null })
            .pipe(Effect.flip);
          assert.strictEqual(notReady._tag, "PublicationNotReady");
        }).pipe(Effect.provide(layer));
      }).pipe(Effect.scoped),
  );

  it.effect("reads a publish date typed by hand without a post file", () =>
    Effect.gen(function* () {
      const { vaultFolder, layer } = yield* setUp();
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      yield* Effect.gen(function* () {
        const writing = yield* Writing;
        const post = yield* writing.create(POST);
        const file = path.join(vaultFolder, "Writing", `${post.id}.md`);
        const markdown = yield* fs.readFileString(file);
        yield* fs.writeFileString(
          file,
          markdown.replace(
            "reference-form: footnotes\n",
            "reference-form: footnotes\npublished: 2026-11-28\n",
          ),
        );
        const read = yield* writing.get(post.id);
        assert.deepStrictEqual(read.published, { date: "2026-11-28", file: null, url: null });
        yield* writing.save({ ...post, body: `${POST.body} Edited.` });
        assert.include(yield* fs.readFileString(file), "published: 2026-11-28\n");
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.scoped),
  );
  it.effect("keeps a mark made while the piece is saved", () =>
    Effect.gen(function* () {
      const { layer } = yield* setUp();
      yield* Effect.gen(function* () {
        const writing = yield* Writing;
        const post = yield* writing.create(POST);
        const edits = Array.from({ length: 8 }, (_, n) =>
          writing.save({ ...post, body: `${POST.body} Edit ${n}.` }),
        );
        yield* Effect.all(
          [...edits, writing.markPublished({ id: post.id, date: "2026-11-28", url: null })],
          { concurrency: "unbounded" },
        );
        assert.strictEqual((yield* writing.get(post.id)).published?.date, "2026-11-28");
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.scoped),
  );

  it.effect("reads a wrong publish date or an empty address as missing, and keeps the piece", () =>
    Effect.gen(function* () {
      const { vaultFolder, layer } = yield* setUp();
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      yield* Effect.gen(function* () {
        const writing = yield* Writing;
        const post = yield* writing.create(POST);
        const file = path.join(vaultFolder, "Writing", `${post.id}.md`);
        const markdown = yield* fs.readFileString(file);
        const typed = (lines: string) =>
          fs.writeFileString(
            file,
            markdown.replace("reference-form: footnotes\n", `reference-form: footnotes\n${lines}`),
          );
        yield* typed("published: 2026-13-01\n");
        assert.isNull((yield* writing.get(post.id)).published);
        yield* typed("published: 2026-11-28\npublished-url:\n");
        assert.deepStrictEqual((yield* writing.get(post.id)).published, {
          date: "2026-11-28",
          file: null,
          url: null,
        });
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.scoped),
  );

  it.effect(
    "sends a Blog post to the website on GitHub and records it only once it is online",
    () =>
      Effect.gen(function* () {
        const { layer } = yield* setUp();
        const sent: Array<SitePost> = [];
        const sentAt = (index: number) => sent[index] ?? assert.fail(`post ${index} not sent`);
        const website = Layer.succeed(Website, {
          status: Stream.empty,
          sites: Effect.succeed([]),
          choose: () => Effect.die("not chosen here"),
          send: (post) => Effect.sync(() => void sent.push(post)),
          creation: Stream.empty,
          create: () => Effect.die("not created here"),
          address: () => Effect.die("no address here"),
          setAddress: () => Effect.die("no address here"),
        });
        yield* TestClock.setTime(new Date(2026, 11, 3, 9, 30).getTime());
        yield* Effect.gen(function* () {
          const writing = yield* Writing;
          yield* (yield* Settings.Settings).setSiteGitHub({
            repository: "bogreolen/bogreolen.github.io",
            name: "Bogreolen",
            url: "https://bogreolen.github.io",
          });
          const post = yield* writing.create(POST);

          assert.deepStrictEqual(yield* writing.publish({ id: post.id, replace: false }), {
            _tag: "Sent",
          });
          assert.isNull((yield* writing.get(post.id)).published);
          const first = sentAt(0);
          assert.deepInclude(first, { date: "2026-12-03", previous: null });
          assert.include(first.markdown, "[^1]: Cal Newport, *Deep Work*");

          const record = {
            date: "2026-12-03",
            file: "github.com/bogreolen/bogreolen.github.io/src/_posts/2026-12-03-a-busy-day.md",
            url: "https://bogreolen.github.io/2026/12/03/a-busy-day/",
          };
          yield* first.onOnline(record);
          assert.deepStrictEqual((yield* writing.get(post.id)).published, record);

          yield* TestClock.adjust("1 day");
          yield* writing.publish({ id: post.id, replace: false });
          assert.deepInclude(sentAt(1), { date: record.date, previous: record.file });
        }).pipe(
          Effect.provide(
            Layer.effect(Writing, make).pipe(Layer.provide(website), Layer.provide(layer)),
          ),
          Effect.provide(layer),
        );
      }).pipe(Effect.scoped),
  );

  it.effect("records a Blog post that goes online in the Vault it was sent from", () =>
    Effect.gen(function* () {
      const { dirs, vaultFolder, layer } = yield* setUp();
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const sent: Array<SitePost> = [];
      const website = Layer.succeed(Website, {
        status: Stream.empty,
        sites: Effect.succeed([]),
        choose: () => Effect.die("not chosen here"),
        send: (post) => Effect.sync(() => void sent.push(post)),
        creation: Stream.empty,
        create: () => Effect.die("not created here"),
        address: () => Effect.die("no address here"),
        setAddress: () => Effect.die("no address here"),
      });
      yield* Effect.gen(function* () {
        const writing = yield* Writing;
        const settings = yield* Settings.Settings;
        yield* settings.setSiteGitHub({
          repository: "bogreolen/bogreolen.github.io",
          name: "Bogreolen",
          url: "https://bogreolen.github.io",
        });
        const post = yield* writing.create(POST);
        yield* writing.publish({ id: post.id, replace: false });
        const other = path.join(dirs.homeDir, "Other");
        yield* settings.completeSetup({ language: "en", vaultFolder: other, action: "create" });
        yield* writing.create(POST);

        const record = { date: "2026-12-03", file: "github.com/a/b/post.md", url: null };
        yield* (sent[0] ?? assert.fail("not sent")).onOnline(record);

        const file = (folder: string) => path.join(folder, "Writing", `${post.id}.md`);
        assert.include(yield* fs.readFileString(file(vaultFolder)), "published: 2026-12-03");
        assert.notInclude(yield* fs.readFileString(file(other)), "published");
      }).pipe(
        Effect.provide(
          Layer.effect(Writing, make).pipe(Layer.provide(website), Layer.provide(layer)),
        ),
        Effect.provide(layer),
      );
    }).pipe(Effect.scoped),
  );
});
