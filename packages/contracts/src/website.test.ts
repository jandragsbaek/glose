import { assert, describe, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { domainOf, SiteManifest, sitePostPath, sitePostUrl } from "./website.ts";

const MANIFEST = {
  glose: 1,
  name: "Bogreolen",
  url: "https://bogreolen.github.io/",
  posts: "src/_posts",
  postUrl: "/{year}/{month}/{day}/{slug}/",
} as const;

const isManifest = Schema.is(SiteManifest);

describe("glose-site.json", () => {
  it("names the post's file in the posts folder and its address on the site", () => {
    assert.strictEqual(
      sitePostPath(MANIFEST, "2026-12-03", "Hvorfor jeg læser langsomt"),
      "src/_posts/2026-12-03-hvorfor-jeg-laeser-langsomt.md",
    );
    assert.strictEqual(
      sitePostUrl(MANIFEST, "2026-12-03", "Hvorfor jeg læser langsomt"),
      "https://bogreolen.github.io/2026/12/03/hvorfor-jeg-laeser-langsomt/",
    );
  });

  it("keeps the path of a project site's address", () => {
    const project = { ...MANIFEST, url: "https://bogreolen.github.io/boger/" };
    assert.strictEqual(
      sitePostUrl(project, "2026-12-03", "Klara og solen"),
      "https://bogreolen.github.io/boger/2026/12/03/klara-og-solen/",
    );
  });

  it("refuses a posts folder outside the repository and an address that is not https", () => {
    assert.isTrue(isManifest({ ...MANIFEST, posts: "src/_posts" }));
    assert.isFalse(isManifest({ ...MANIFEST, posts: "../outside" }));
    assert.isFalse(isManifest({ ...MANIFEST, posts: "/etc" }));
    assert.isFalse(isManifest({ ...MANIFEST, posts: "src/./_posts" }));
    assert.isFalse(isManifest({ ...MANIFEST, url: "http://bogreolen.github.io" }));
    assert.isTrue(isManifest({ ...MANIFEST, url: "https://bogreolen.github.io/boger/" }));
  });

  it("takes one of the three designs, and none", () => {
    assert.isTrue(isManifest({ ...MANIFEST, design: "koptisk" }));
    assert.isTrue(isManifest(MANIFEST));
    assert.isFalse(isManifest({ ...MANIFEST, design: "noir" }));
  });
});

describe("her own address", () => {
  it("finds the domain in what she typed", () => {
    assert.strictEqual(domainOf("bogreolen.dk"), "bogreolen.dk");
    assert.strictEqual(domainOf(" https://Www.Bogreolen.dk/om/ "), "www.bogreolen.dk");
    assert.strictEqual(domainOf("bogreolen.dk."), "bogreolen.dk");
  });

  it("refuses what is not a domain of her own", () => {
    assert.isNull(domainOf(""));
    assert.isNull(domainOf("bogreolen"));
    assert.isNull(domainOf("bog reolen.dk"));
    assert.isNull(domainOf("bogreolen.github.io"));
    assert.isNull(domainOf("-bogreolen.dk"));
  });
});
