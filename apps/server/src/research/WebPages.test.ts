import { assert, describe, it } from "@effect/vitest";
import * as NodeHttp from "node:http";
import * as NodeZlib from "node:zlib";

import { isPublicAddress, readCapped, webUrl } from "./WebPages.ts";

describe("isPublicAddress", () => {
  it("refuses this computer and its own networks", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.10",
      "169.254.169.254",
      "100.78.30.45",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:a00:1",
      "::7f00:1",
      "64:ff9b::7f00:1",
      "2002:7f00:1::",
      "2001:db8::1",
      "2001:0:4136:e378::1",
      "fec0::1",
      "100::1",
    ]) {
      assert.isFalse(isPublicAddress(address), address);
    }
  });

  it("allows addresses on the open internet", () => {
    for (const address of [
      "93.184.215.14",
      "2606:4700::6810:84e5",
      "::ffff:8.8.8.8",
      "::ffff:808:808",
      "64:ff9b::808:808",
    ]) {
      assert.isTrue(isPublicAddress(address), address);
    }
  });
});

describe("webUrl", () => {
  it("reads only http and https pages without a sign-in in the address", () => {
    assert.strictEqual(webUrl(" https://a.example/x#part ")?.href, "https://a.example/x");
    assert.isNull(webUrl("file:///etc/passwd"));
    assert.isNull(webUrl("https://user:secret@a.example/"));
    assert.isNull(webUrl("not an address"));
  });
});

describe("readCapped", () => {
  it("ends with an error when a compressed body stops and the request is aborted", async () => {
    const server = NodeHttp.createServer((_, response) => {
      response.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
      response.write(NodeZlib.gzipSync("<p>start</p>").subarray(0, 10));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    assert.isNotNull(address);
    assert(typeof address !== "string", "no TCP port");
    const { port } = address;
    const abort = new AbortController();
    const response = await new Promise<NodeHttp.IncomingMessage>((resolve, reject) => {
      NodeHttp.get(`http://127.0.0.1:${port}/`, { signal: abort.signal }, resolve).on(
        "error",
        reject,
      );
    });
    const reading = readCapped(response).then(
      () => "ended",
      () => "failed",
    );
    abort.abort();
    const outcome = await reading;
    server.closeAllConnections();
    server.close();
    assert.strictEqual(outcome, "failed");
  });
});
