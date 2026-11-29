import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";

import * as Settings from "../settings/Settings.ts";
import { layerServices, makeDirs } from "../testkit/services.ts";
import * as Courses from "./Courses.ts";

const withVault = <A, E>(
  test: (vault: {
    readonly folder: string;
    readonly courses: Courses.Courses["Service"];
  }) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
) =>
  Effect.gen(function* () {
    const dirs = yield* makeDirs;
    const folder = (yield* Path.Path).join(dirs.homeDir, "Glose");
    return yield* Effect.gen(function* () {
      yield* (yield* Settings.Settings).completeSetup({
        language: "en",
        vaultFolder: folder,
        action: "create",
      });
      return yield* test({ folder, courses: yield* Courses.Courses });
    }).pipe(Effect.provide(layerServices(dirs)));
  }).pipe(Effect.scoped);

it.layer(NodeServices.layer)("Courses", (it) => {
  it.effect("writes a Course file in Courses that other editors can read", () =>
    withVault(({ folder, courses }) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        yield* TestClock.setTime(new Date(2026, 10, 29, 9, 30).getTime());

        yield* courses.save({ name: "Practical AI: Engineering", lessonsAWeek: 3 });

        assert.strictEqual(
          yield* fs.readFileString(path.join(folder, "Courses", "Practical AI Engineering.md")),
          [
            "---",
            "glose: course",
            'name: "Practical AI: Engineering"',
            "lessons-a-week: 3",
            "created: 2026-11-29",
            "updated: 2026-11-29",
            "---",
            "",
          ].join("\n"),
        );
        assert.deepStrictEqual(yield* courses.list, [
          { name: "Practical AI: Engineering", lessonsAWeek: 3 },
        ]);
      }),
    ),
  );

  it.effect("changes the Course's own file, whatever case the name is typed in", () =>
    withVault(({ folder, courses }) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const file = path.join(folder, "Courses", "My course.md");
        yield* fs.makeDirectory(path.join(folder, "Courses"));
        yield* fs.writeFileString(
          file,
          "---\nglose: course\nname: Writing for the Web\nlessons-a-week: nine\ntags: [course]\n---\n\nMy own words.\n",
        );

        assert.deepStrictEqual(yield* courses.list, []);
        const saved = yield* courses.save({ name: "writing for the web", lessonsAWeek: 7 });

        assert.deepStrictEqual(saved, { name: "Writing for the Web", lessonsAWeek: 7 });
        assert.deepStrictEqual(yield* fs.readDirectory(path.join(folder, "Courses")), [
          "My course.md",
        ]);
        const markdown = yield* fs.readFileString(file);
        assert.include(markdown, "lessons-a-week: 7");
        assert.include(markdown, "tags:");
        assert.isTrue(markdown.endsWith("\nMy own words.\n"));
      }),
    ),
  );
});
