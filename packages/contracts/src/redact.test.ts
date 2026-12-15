import { assert, describe, it } from "@effect/vitest";

import { redact } from "./redact.ts";

describe("redact", () => {
  it("writes the home folder as ~ and leaves a longer folder name alone", () => {
    assert.strictEqual(
      redact("Vault: /srv/jan/Glose, other: /srv/janet/x", "/srv/jan"),
      "Vault: ~/Glose, other: /srv/janet/x",
    );
  });

  it("hides a home folder it was not told about, on every system", () => {
    assert.strictEqual(
      redact("/home/jan/Glose and /Users/Jan/Glose and C:\\Users\\Jan\\Glose", null),
      "~/Glose and ~/Glose and ~\\Glose",
    );
  });

  it("hides a home folder whose name has a space, and leaves app paths alone", () => {
    assert.strictEqual(
      redact("C:\\Users\\Jan Dragsbaek\\Glose and /notes/home/intro", null),
      "~\\Glose and /notes/home/intro",
    );
  });

  it("hides a known home folder given with a trailing slash, and never the root", () => {
    assert.strictEqual(redact("/srv/jan/Glose", "/srv/jan/"), "~/Glose");
    assert.strictEqual(redact("/srv/jan/Glose", "/"), "/srv/jan/Glose");
  });

  it("hides a known Windows home folder in any case", () => {
    assert.strictEqual(redact("d:\\data\\jan\\x.md", "D:\\Data\\Jan"), "~\\x.md");
  });

  it("hides quoted secrets with spaces, escaped JSON and camelCase names", () => {
    assert.strictEqual(
      redact(
        '{"password": "correct horse, battery"} {\\"accessToken\\": \\"a b\\"} refreshToken=xyz',
        null,
      ),
      '{"password": "[hidden]"} {\\"accessToken\\": \\"[hidden]\\"} refreshToken=[hidden]',
    );
  });

  it("hides quoted assignments and escaped quotes inside a secret", () => {
    assert.strictEqual(
      redact('password="correct horse battery" {"secret": "a\\"b c"} next', null),
      'password="[hidden]" {"secret": "[hidden]"} next',
    );
  });

  it("hides a secret with a quote in JSON written inside JSON", () => {
    const inner = JSON.stringify({ client_secret: 'pass"phrase with spaces', ok: 1 });
    const outer = JSON.stringify(`text ${inner}`);
    const hidden = redact(outer, null);
    assert.notInclude(hidden, "phrase");
    assert.include(hidden, "ok");
  });

  it("hides a home folder whose name has an apostrophe", () => {
    assert.strictEqual(redact('"C:\\Users\\Sean O\'Connor\\x"', null), '"~\\x"');
  });

  it("hides a quoted home folder whose name has a space", () => {
    assert.strictEqual(redact('"C:\\Users\\Jan Dragsbaek" done', null), '"~" done');
  });

  it("hides only the first word of a home folder that ends a phrase", () => {
    assert.strictEqual(redact("folder is /home/jan and more", null), "folder is ~ and more");
  });

  it("hides secrets written as JSON or as a field", () => {
    assert.strictEqual(
      redact('{"access_token": "abc123secret", "expires_in": 3600} password=hunter2', null),
      '{"access_token": "[hidden]", "expires_in": 3600} password=[hidden]',
    );
  });

  it("hides a Windows home folder written in JSON", () => {
    assert.strictEqual(
      redact(String.raw`text "Could not read D:\\Data\\Jan\\Glose\\x.md"`, "D:\\Data\\Jan"),
      String.raw`text "Could not read ~\\Glose\\x.md"`,
    );
  });

  it("hides tokens, authorization headers, secrets in a query and a user in a URL", () => {
    const text = [
      "push https://jan:ghp_abcdefghijklmnopqrstuvwxyz0123@github.com/jan/vault.git",
      "token github_pat_11ABCDEFG0123456789_abcdefghij",
      "Authorization: Bearer abc.def-ghi.jkl",
      "Authorization: Basic amFu",
      "key sk-proj-abcdefghijklmnopqrstuv",
      "jwt eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4",
      "/auth/callback?code=abc123&state=x&access_token=zzz",
    ].join("\n");
    assert.strictEqual(
      redact(text, null),
      [
        "push https://[hidden]@github.com/jan/vault.git",
        "token [hidden]",
        "Authorization: Bearer [hidden]",
        "Authorization: Basic [hidden]",
        "key [hidden]",
        "jwt [hidden]",
        "/auth/callback?code=[hidden]&state=x&access_token=[hidden]",
      ].join("\n"),
    );
  });
});
