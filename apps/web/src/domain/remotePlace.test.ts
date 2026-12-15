import { assert, describe, it } from "@effect/vitest";

import { remotePlace } from "./remotePlace.ts";

describe("remotePlace", () => {
  it("names a GitHub repository by owner and name", () => {
    assert.deepStrictEqual(remotePlace("git@github.com:jan/glose-vault.git"), {
      label: "github.com/jan/glose-vault",
      href: "https://github.com/jan/glose-vault",
    });
  });

  it("never shows the user and password of another remote", () => {
    assert.strictEqual(remotePlace("https://alice:example@git.example").label, "git.example");
    assert.strictEqual(
      remotePlace("https://alice:example@git.example/jan/vault.git").label,
      "git.example/jan/vault.git",
    );
    assert.strictEqual(
      remotePlace("git@example.com:you/glose-vault.git").label,
      "git@example.com:you/glose-vault.git",
    );
  });
});
