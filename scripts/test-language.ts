/**
 * A7 tests for src/i18n/LanguageResolver.ts. Run with `yarn test:language`
 * (Node 22.6+, --experimental-strip-types).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error -- Node type-stripping needs the .ts extension; the app tsconfig does not allow it.
import { parseTag, resolveLanguage } from "../src/i18n/LanguageResolver.ts";

const tv = (...tags: string[]) => tags.map(languageTag => ({ languageTag }));

test("English US TV on the US site gets en", () => {
  assert.equal(resolveLanguage(tv("en-US"), ["en"]), "en");
  assert.equal(resolveLanguage([{ languageTag: "en-US", languageCode: "en", regionCode: "US" }], ["en"]), "en");
});

test("any TV language on a one-language site gets that site's language", () => {
  assert.equal(resolveLanguage(tv("de-DE"), ["en"]), "en");
  assert.equal(resolveLanguage([], ["en"]), "en");
});

test("shared sites: Hindi and Ukrainian", () => {
  assert.equal(resolveLanguage(tv("hi-IN"), ["en", "hi"]), "hi");
  assert.equal(resolveLanguage(tv("en-IN"), ["en", "hi"]), "en");
  assert.equal(resolveLanguage(tv("ta-IN"), ["en", "hi"]), "en");
  assert.equal(resolveLanguage(tv("uk-UA"), ["ru", "uk"]), "uk");
  assert.equal(resolveLanguage(tv("ru-RU"), ["ru", "uk"]), "ru");
  assert.equal(resolveLanguage(tv("de-DE"), ["ru", "uk"]), "ru");
});

test("second preferred TV language is used when the first doesn't match", () => {
  assert.equal(resolveLanguage(tv("fr-FR", "hi-IN"), ["en", "hi"]), "hi");
});

test("Indonesian legacy code in -> id", () => {
  assert.equal(parseTag("in-ID")!.language, "id");
  assert.equal(resolveLanguage(tv("in-ID"), ["id"]), "id");
  assert.equal(resolveLanguage(tv("in_ID"), ["en", "id"]), "id");
});

test("Chinese: Hong Kong is Traditional and never Simplified", () => {
  const zhSite = ["zh-Hans", "zh-Hant-HK"];
  assert.equal(resolveLanguage(tv("zh-Hant-HK"), zhSite), "zh-Hant-HK");
  assert.equal(resolveLanguage(tv("zh-HK"), zhSite), "zh-Hant-HK");
  assert.equal(resolveLanguage([{ languageTag: "zh-HK", languageCode: "zh", regionCode: "HK" }], zhSite), "zh-Hant-HK");
  assert.equal(resolveLanguage(tv("zh-CN"), zhSite), "zh-Hans");
  assert.equal(resolveLanguage(tv("zh-Hans-CN"), zhSite), "zh-Hans");
  // A Simplified-only site must not hand Simplified to a Hong Kong TV; it falls back to the main language.
  assert.equal(resolveLanguage(tv("zh-HK"), ["en", "zh-Hans"]), "en");
});

test("Portuguese: Brazil vs Portugal", () => {
  assert.equal(resolveLanguage(tv("pt-BR"), ["pt-BR"]), "pt-BR");
  assert.equal(resolveLanguage(tv("pt-PT"), ["pt-PT"]), "pt-PT");
  assert.equal(resolveLanguage(tv("pt-BR"), ["pt-PT", "pt-BR"]), "pt-BR");
  assert.equal(resolveLanguage(tv("pt-PT"), ["pt-PT", "pt-BR"]), "pt-PT");
  assert.equal(resolveLanguage(tv("pt-AO"), ["pt-BR"]), "pt-BR");
});
