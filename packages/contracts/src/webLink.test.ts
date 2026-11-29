import { assert, describe, it } from "@effect/vitest";

import {
  findWebLinks,
  opensAsLink,
  outsideWebLink,
  webAddress,
  webLinkCount,
  webLinkWords,
} from "./webLink.ts";

const words = (body: string) =>
  findWebLinks(body).map((link) => [body.slice(link.textStart, link.textEnd), link.address]);

describe("findWebLinks", () => {
  it("finds the forms kramdown publishes as links", () => {
    assert.deepStrictEqual(
      words(
        'See [Newport\'s *post*](https://calnewport.com/a_b_) and [Deep Work](https://en.wikipedia.org/wiki/Deep_Work_(book) "Book"), or <https://example.com/x>.',
      ),
      [
        ["Newport's *post*", "https://calnewport.com/a_b_"],
        ["Deep Work", "https://en.wikipedia.org/wiki/Deep_Work_(book)"],
        ["https://example.com/x", "https://example.com/x"],
      ],
    );
  });

  it("leaves References, images, code and bare addresses alone", () => {
    assert.deepStrictEqual(
      words("A [[Note]]{p. 4} and ![pic](a.png) and `[x](y)` and https://example.com."),
      [],
    );
  });

  it("keeps a Reference inside the words as part of the link", () => {
    const body = "[see [[Note]]{p. 4}](https://x.com) now";
    const [link] = findWebLinks(body);
    assert.strictEqual(link?.end, body.indexOf(" now"));
  });
});

describe("webAddress", () => {
  it("adds https:// to a site name and escapes what would break the Markdown", () => {
    assert.strictEqual(webAddress(" example.com/a b "), "https://example.com/a%20b");
    assert.strictEqual(webAddress("https://x.com/a)b"), "https://x.com/a%29b");
    assert.strictEqual(webAddress("https://x.com/Deep_(book)"), "https://x.com/Deep_(book)");
  });

  it("refuses what is not a web page", () => {
    assert.isNull(webAddress("javascript:alert(1)"));
    assert.isNull(webAddress("hello"));
    assert.isNull(webAddress(""));
  });
});

describe("opensAsLink", () => {
  it("opens web pages and email only", () => {
    assert.isTrue(opensAsLink("https://x.com"));
    assert.isTrue(opensAsLink("mailto:a@b.dk"));
    assert.isFalse(opensAsLink("javascript:alert(1)"));
    assert.isFalse(opensAsLink("/about"));
  });
});

describe("webLinkWords", () => {
  it("keeps the words and blanks the marks and address", () => {
    assert.strictEqual(
      webLinkWords("a [b c](https://x.com/_y_) d"),
      "a  b c                     d",
    );
  });
});

describe("outsideWebLink", () => {
  it("moves a new Reference from inside a link to just after it", () => {
    const body = "See [the post](https://x.com) here.";
    const after = body.indexOf(" here");
    assert.deepStrictEqual(outsideWebLink(body, 7, 7), { from: after, to: after });
    assert.deepStrictEqual(outsideWebLink(body, 3, 3), { from: 3, to: 3 });
  });
});

describe("webLinkCount", () => {
  it("counts each link to a web page, and no other link", () => {
    const body = [
      "[One](https://a.com) and [one again](https://a.com), <http://b.org>.",
      "[Mail](mailto:x@y.z), [About](/about), [[Deep Work]]{p. 3}, `[code](https://c.com)`",
    ].join("\n\n");
    assert.strictEqual(webLinkCount(body), 3);
  });
});
