import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error node runs the .ts file directly (--experimental-strip-types)
import { parseCategories, pickCategories, fallbackCategories, findById, findByKey, describeCategories, sameCategories } from "../src/helpers/SiteCategories.ts";

const info = [
  { key: "preschool", id: 455, label: "Preschool", exists: true },
  { key: "primary", id: 454, label: "Primary School", exists: true },
  { key: "teens", id: 812, label: "Teens", exists: true },
  { key: "missing", id: 900, label: "Gone", exists: false }
];

test("keeps every category the site sends, in its order", () => {
  assert.deepEqual(parseCategories(info).map((c: any) => c.key), ["preschool", "primary", "teens"]);
});

test("drops bad entries and repeats", () => {
  const list = parseCategories([{ key: "a", id: 0 }, { key: "", id: 3 }, { id: 4 }, { key: "b", id: "7" }, { key: "b", id: 8 }, { key: "c", id: 7 }, null]);
  assert.deepEqual(list.map((c: any) => [c.key, c.id]), [["b", 7]]);
  assert.deepEqual(parseCategories("nope"), []);
});

test("one category works", () => {
  const list = pickCategories(parseCategories([{ key: "primary", id: 454 }]), { primary: 454, preschool: 455 });
  assert.equal(list.length, 1);
});

test("falls back to sites.json order when the site sends nothing", () => {
  assert.deepEqual(pickCategories([], { primary: 454, preschool: 455 }).map((c: any) => c.key), ["primary", "preschool"]);
  assert.deepEqual(pickCategories(null, undefined), []);
  assert.deepEqual(fallbackCategories({ primary: 454 }).map((c: any) => c.id), [454]);
});

test("lookups and log line", () => {
  const list = parseCategories(info);
  assert.equal(findById(list, 812)?.key, "teens");
  assert.equal(findById(list, 999), null);
  assert.equal(findById(list, null), null);
  assert.equal(findByKey(list, "primary")?.id, 454);
  assert.equal(describeCategories(list), 'preschool=455 "Preschool", primary=454 "Primary School", teens=812 "Teens"');
  assert.equal(describeCategories(parseCategories([{ key: "primary", id: 454 }])), "primary=454");
  assert.equal(describeCategories([]), "none");
});

test("names: app translation for known keys, site label otherwise", () => {
  // @ts-expect-error node runs the .ts file directly
  return import("../src/helpers/SiteCategories.ts").then(({ categoryName }) => {
    const t = (_k: string, fb: string) => `T:${fb}`;
    assert.equal(categoryName(t, { key: "primary", id: 1, label: "K-6" }), "T:Primary School");
    assert.equal(categoryName(t, { key: "preschool", id: 2 }), "T:Preschool");
    assert.equal(categoryName(t, { key: "teens", id: 3, label: "Teens" }), "Teens");
    assert.equal(categoryName(t, { key: "x", id: 4 }), "");
    assert.equal(categoryName(t, null), "");
  });
});

test("images: https only, and re-parsing saved data keeps them", () => {
  const list = parseCategories([
    { key: "teens", id: 3, browse_image: "https://x.test/b.jpg", today_image: "http://x.test/t.png" },
    { key: "primary", id: 4, browse_image: null }
  ]);
  assert.equal(list[0].browseImage, "https://x.test/b.jpg");
  assert.equal(list[0].todayImage, undefined);
  assert.equal(list[1].browseImage, undefined);
  assert.deepEqual(parseCategories(JSON.parse(JSON.stringify(list))), list);
});

test("change detection", () => {
  const a = parseCategories([{ key: "primary", id: 454 }, { key: "preschool", id: 455 }]);
  const b = parseCategories([{ key: "primary", id: 454 }, { key: "preschool", id: 455 }, { key: "teens", id: 9 }]);
  assert.equal(sameCategories(a, a), true);
  assert.equal(sameCategories(a, b), false);
  assert.equal(sameCategories(a, [...a].reverse()), false);
});
