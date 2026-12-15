#!/usr/bin/env node
/**
 * A1: site registry check. Run with `yarn check:sites`.
 *
 * 1. Validates src/sites/sites.json: every entry has every field, ids are
 *    unique, addresses are https, and the default site is enabled.
 * 2. Fails if any Superbook site domain appears in app code outside
 *    src/sites/. Every address must come from getActiveSite().
 * 3. Fails if a storage call uses a literal key instead of StorageKeys.
 *
 * Exit code 1 on any problem, so it can run in CI or before a release build.
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const sitesDir = path.join(root, "src", "sites");
const registry = JSON.parse(fs.readFileSync(path.join(sitesDir, "sites.json"), "utf8"));
const problems = [];

// ---- 1. registry shape -------------------------------------------------
const REQUIRED = Object.fromEntries([
  ["id", "string"],
  ["label", "string"],
  ["siteUrl", "string"],
  ["apiBase", "string"],
  ["oauthBase", "string"],
  ["clientId", "string"],
  ["contentLanguage", "string"],
  ["appLanguages", "array"],
  ["logo", "string"],
  ["privacyUrl", "string"],
  ["rtl", "boolean"],
  ["enabled", "boolean"]
]);
const typeOf = v => (Array.isArray(v) ? "array" : typeof v);
const ids = new Set();
for (const site of registry.sites) {
  const where = `sites.json "${site.id || "?"}"`;
  for (const [key, type] of Object.entries(REQUIRED)) {
    if (typeOf(site[key]) !== type) problems.push(`${where}: "${key}" should be ${type}`);
  }
  if (ids.has(site.id)) problems.push(`${where}: duplicate id`);
  ids.add(site.id);
  for (const key of ["siteUrl", "apiBase", "oauthBase", "privacyUrl"]) {
    if (typeof site[key] === "string" && !site[key].startsWith("https://")) problems.push(`${where}: ${key} must start with https://`);
  }
  if (typeof site.apiBase === "string" && typeof site.siteUrl === "string" && !site.apiBase.startsWith(site.siteUrl)) {
    problems.push(`${where}: apiBase is not on siteUrl`);
  }
  if (Array.isArray(site.appLanguages) && site.appLanguages.length === 0) problems.push(`${where}: appLanguages is empty`);
  if (site.devOnly && site.enabled) problems.push(`${where}: a devOnly site must not be enabled`);
}
const liveSites = registry.sites.filter(s => !s.devOnly);
const defaultSite = registry.sites.find(s => s.id === registry.defaultSiteId);
if (!defaultSite || !defaultSite.enabled) problems.push(`defaultSiteId "${registry.defaultSiteId}" must name an enabled site`);
const enabled = liveSites.filter(s => s.enabled).map(s => s.id);

// ---- 2. no site domains outside src/sites ------------------------------
// Registrable domain of each site ("learn.superbookacademy.com" -> "superbookacademy.com").
const domains = new Set();
for (const site of registry.sites) {
  const host = new URL(site.siteUrl).hostname;
  domains.add(host.split(".").slice(-2).join("."));
}
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const domainRe = new RegExp(`(^|[^a-z0-9-])(${[...domains].map(escape).join("|")})\\b`, "i");

const SCAN = ["src", "App.tsx", "app.config.js", "plugins"];
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".json"]);
const files = [];
const walk = p => {
  const stat = fs.statSync(p);
  if (stat.isDirectory()) {
    if (path.resolve(p) === sitesDir) return;
    for (const name of fs.readdirSync(p)) walk(path.join(p, name));
  } else if (EXTENSIONS.has(path.extname(p))) files.push(p);
};
for (const entry of SCAN) {
  const p = path.join(root, entry);
  if (fs.existsSync(p)) walk(p);
}
for (const file of files) {
  fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    const m = line.match(domainRe);
    if (m) problems.push(`${path.relative(root, file)}:${i + 1}: site address "${m[2]}" outside src/sites (use getActiveSite())`);
  });
}

// ---- 3. storage keys only from StorageKeys (A3) --------------------------
// A literal key passed straight to storage would skip the site prefix.
const literalKeyRe = /(?:AsyncStorage\.(?:getItem|setItem|removeItem)|CachedData\.(?:get|set)AsyncStorage)\(\s*["'`]/;
for (const file of files) {
  if (file.endsWith(path.join("helpers", "StorageKeys.ts"))) continue;
  fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    if (literalKeyRe.test(line)) problems.push(`${path.relative(root, file)}:${i + 1}: literal storage key (use StorageKeys)`);
  });
}

if (problems.length) {
  console.error(`Site registry check failed (${problems.length}):`);
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log(`Site registry OK: ${liveSites.length} sites (${enabled.join(", ")} enabled), ${files.length} files scanned for ${domains.size} domains.`);
