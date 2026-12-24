import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error node runs the .ts file directly (--experimental-strip-types)
import { freshRequest, withCacheBuster, isSiteApiRead } from "../src/helpers/FreshFetch.ts";

const API = "https://sbamemberdev.example/wp-json/superbook/v1";

test("API reads get no-cache headers and a cache buster", () => {
  const [url, init] = freshRequest(`${API}/info`, { headers: { Accept: "application/json" } }, 123);
  assert.equal(url, `${API}/info?_=123`);
  assert.deepEqual(init.headers, { Accept: "application/json", "Cache-Control": "no-cache", Pragma: "no-cache" });
  assert.equal(freshRequest(`${API}/today?category=454`, undefined, 5)[0], `${API}/today?category=454&_=5`);
});

test("writes, pairing calls and other hosts are untouched", () => {
  const post = { method: "POST", body: "{}" };
  assert.deepEqual(freshRequest(`${API}/device/cancel`, post), [`${API}/device/cancel`, post]);
  assert.deepEqual(freshRequest(`${API}/auth/token`, undefined), [`${API}/auth/token`, undefined]);
  assert.deepEqual(freshRequest("https://cdn.example/video.mp4", undefined), ["https://cdn.example/video.mp4", undefined]);
  assert.equal(isSiteApiRead(`${API}/info`, "get"), true);
});

test("cache buster replaces an old one and keeps a #hash", () => {
  assert.equal(withCacheBuster("https://x/a?_=1&b=2", 9), "https://x/a?_=9&b=2");
  assert.equal(withCacheBuster("https://x/a#top", 9), "https://x/a?_=9#top");
});

test("Headers-like objects are updated in place", () => {
  const seen: Record<string, string> = {};
  const headers = { set: (k: string, v: string) => { seen[k] = v; } };
  freshRequest(`${API}/info`, { headers }, 1);
  assert.deepEqual(seen, { "Cache-Control": "no-cache", Pragma: "no-cache" });
});
