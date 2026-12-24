import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error node runs the .ts file directly (--experimental-strip-types)
import { pickOfflineLesson, lessonFromDownload } from "../src/helpers/OfflineToday.ts";

const dl = (key: string, date: string, category = 454, title = "Stand Up") => ({
  downloadKey: `cbn-schedule:${key}`, source: "cbn-schedule", title, category, scheduledDate: date,
  messageFiles: [{ id: "v1", name: "Episode", url: "https://cdn/v1.mp4", fileType: "video" }]
});
const saved = { scheduledDate: "2026-12-24", lessonTitle: "Stand Up (saved)" };

test("saved /today answer is used when no newer download exists", () => {
  assert.equal(pickOfflineLesson(saved, [dl("1", "2026-12-24"), dl("2", "2026-12-25")], 454, "2026-12-24"), saved);
});

test("same lesson on two dates: today's offline view finds it on either day", () => {
  const downloads = [dl("1", "2026-12-24"), dl("2", "2026-12-25")];
  assert.equal((pickOfflineLesson(null, downloads, 454, "2026-12-24") as any).scheduledDate, "2026-12-24");
  assert.equal((pickOfflineLesson(null, downloads, 454, "2026-12-25") as any).scheduledDate, "2026-12-25");
});

test("the next lesson takes over once its date arrives, even while offline", () => {
  const next = dl("3", "2026-12-26", 454, "Be Brave");
  assert.equal((pickOfflineLesson(saved, [next], 454, "2026-12-26") as any).lessonTitle, "Be Brave");
  assert.equal(pickOfflineLesson(saved, [next], 454, "2026-12-25"), saved); // not yet
});

test("other school types, catalog downloads and empty downloads are ignored", () => {
  const other = dl("4", "2026-12-24", 1704, "Be a Hero!");
  const catalog = { ...dl("5", "2026-12-24"), source: "provider" };
  const empty = { ...dl("6", "2026-12-24"), messageFiles: [] };
  assert.equal(pickOfflineLesson(null, [other, catalog, empty], 454, "2026-12-24"), null);
  assert.equal((pickOfflineLesson(null, [other], 1704, "2026-12-24") as any).lessonTitle, "Be a Hero!");
});

test("download becomes a playable lesson", () => {
  const l = lessonFromDownload(dl("1", "2026-12-24"));
  assert.equal(l.files.length, 1);
  assert.deepEqual([l.files[0].url, l.files[0].mediaType, l.files[0].title], ["https://cdn/v1.mp4", "video", "Episode"]);
  assert.equal(l.category, 454);
});
