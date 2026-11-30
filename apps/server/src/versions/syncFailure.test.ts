import { assert, describe, it } from "@effect/vitest";

import { classify, cleanGitMessage } from "./syncFailure.ts";

describe("cleanGitMessage", () => {
  it("removes every form of a sign-in git or a helper may print", () => {
    const said = [
      "fatal: unable to access 'https://jan:hunter2@example.com/vault.git/': 403",
      "> Authorization: Negotiate YIIGzgYGKwYBBQUCoIIGwjCCBr6g",
      "remote: token ghp_abcdefghijklmnopqrstuvwxyz0123456789 is invalid",
      "\u001B[31merror:\u001B[0m in C:/Users/jan/Glose\r",
    ].join("\n");

    const clean = cleanGitMessage(said, "C:\\Users\\jan");

    assert.strictEqual(
      clean,
      [
        "fatal: unable to access 'https://example.com/vault.git/': 403",
        "> Authorization: [hidden]",
        "remote: token [hidden] is invalid",
        "error: in ~/Glose",
      ].join("\n"),
    );
  });

  it("keeps the end of a long message, where git says what failed", () => {
    const clean = cleanGitMessage(`${"x".repeat(5000)}\nfatal: the end`, "/home/jan");
    assert.isTrue(clean.startsWith("…"));
    assert.isTrue(clean.endsWith("fatal: the end"));
  });
});

describe("classify", () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    [
      "remote: Invalid username or token. Password authentication is not supported for Git operations.\nfatal: Authentication failed for 'https://github.com/jan/glose-vault.git/'",
      "sign-in",
    ],
    [
      "git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.",
      "sign-in",
    ],
    [
      "remote: Repository not found.\nfatal: repository 'https://github.com/jan/glose-vault.git/' not found",
      "not-found",
    ],
    [
      "remote: Permission to jan/glose-vault.git denied to anna.\nfatal: unable to access 'https://github.com/jan/glose-vault.git/': The requested URL returned error: 403",
      "denied",
    ],
    [
      "fatal: unable to access 'https://github.com/jan/glose-vault.git/': Could not resolve host: github.com",
      "offline",
    ],
    [
      " ! [rejected]        HEAD -> main (fetch first)\nerror: failed to push some refs to 'github.com:jan/glose-vault.git'",
      "rejected",
    ],
    [
      "fatal: Unable to create '/home/jan/Glose/.git/index.lock': File exists.\n\nAnother git process seems to be running in this repository",
      "busy",
    ],
    ["error: something new went wrong", "other"],
  ];
  it.each(cases)("reads %s as %s", (said, cause) => {
    assert.strictEqual(classify(said, false).cause, cause);
  });

  it("names the file GitHub refuses as too large", () => {
    const said =
      "remote: error: File Course videos/Day 1.mp4 is 230.50 MB; this exceeds GitHub's file size limit of 100.00 MB\nremote: error: GH001: Large files detected.";
    assert.deepStrictEqual(classify(said, false), {
      cause: "too-large",
      file: "Course videos/Day 1.mp4",
    });
  });

  it("reads a run git did not finish in time as timed out, whatever it printed", () => {
    assert.strictEqual(classify("Cloning…", true).cause, "timed-out");
  });
});
