import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error node runs the .ts file directly (--experimental-strip-types)
import { rtlText, isRtlLanguage, firstStrongDirection } from "../src/helpers/TextDirection.ts";

const RLM = "\u200F";

test("English is never changed", () => {
  for (const s of ["Primary School", "Lesson 1: Jesus Forgives My Sins", "2 videos", "", "!!!"]) assert.equal(rtlText(s), s);
});

test("Arabic that already starts with an Arabic letter is left alone", () => {
  assert.equal(rtlText("درس اليوم!"), "درس اليوم!");
  assert.equal(rtlText("1. الدرس الأول"), "1. الدرس الأول"); // digits are weak, first letter is Arabic
});

test("Arabic that starts with a Latin word gets a right-to-left mark", () => {
  assert.equal(rtlText("Superbook: درس اليوم!"), RLM + "Superbook: درس اليوم!");
  assert.equal(rtlText(RLM + "Superbook: درس"), RLM + "Superbook: درس"); // not twice
});

test("Farsi and Hebrew count too; other values pass through", () => {
  assert.equal(rtlText("GizmoGo! پیش‌دبستانی"), RLM + "GizmoGo! پیش‌دبستانی");
  assert.equal(rtlText("TV שיעור"), RLM + "TV שיעור");
  assert.equal(rtlText(42 as any), 42);
  assert.equal(rtlText(null as any), null);
});

test("language tags and first strong letter", () => {
  assert.equal(isRtlLanguage("ar"), true);
  assert.equal(isRtlLanguage("fa-IR"), true);
  assert.equal(isRtlLanguage("en-US"), false);
  assert.equal(isRtlLanguage(undefined), false);
  assert.equal(firstStrongDirection("123 abc"), "ltr");
  assert.equal(firstStrongDirection("123 عربي"), "rtl");
  assert.equal(firstStrongDirection("123 !"), null);
});
