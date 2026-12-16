#!/usr/bin/env node
/**
 * A4: translation key check. Run with `yarn check:i18n`.
 *
 * Finds every t("some.key") / i18n.t("some.key") call in src/ and App.tsx
 * and checks that en.json has that key (plural keys count as present when
 * en.json has some.key_one and some.key_other). Exits 1 on a missing key.
 *
 *   --unused     also list en.json keys that no code uses (report only)
 *   --defaults   print missing keys with the inline English default from the
 *                call, as JSON, to help fill en.json
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const en = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/locales/en.json"), "utf8"));
const args = new Set(process.argv.slice(2));

// Flatten en.json to "a.b.c" -> value.
const enKeys = new Map();
const flatten = (obj, prefix) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") flatten(v, key);
    else enKeys.set(key, v);
  }
};
flatten(en, "");
const PLURAL_SUFFIXES = ["_zero", "_one", "_two", "_few", "_many", "_other"];
const hasKey = key => enKeys.has(key) || enKeys.has(`${key}_other`);

// Collect source files.
const files = [];
const walk = p => {
  const stat = fs.statSync(p);
  if (stat.isDirectory()) {
    if (path.basename(p) === "locales") return;
    for (const name of fs.readdirSync(p)) walk(path.join(p, name));
  } else if (/\.(tsx?|jsx?)$/.test(p)) files.push(p);
};
walk(path.join(root, "src"));
if (fs.existsSync(path.join(root, "App.tsx"))) files.push(path.join(root, "App.tsx"));

// t("key") or t("key", "English default") or t("key", { ..., defaultValue: "..." }).
const callRe = /(?<![\w.$])(?:i18n\.)?t\(\s*(["'])([A-Za-z0-9_.-]+)\1\s*(?:,\s*(["'`])((?:\\.|(?!\3)[^\\])*)\3)?/g;
const dynamicRe = /(?<![\w.$])(?:i18n\.)?t\(\s*(?!["')])[A-Za-z_`]/g;

const used = new Map(); // key -> [{ file, line, fallback }]
const dynamic = [];
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const lineOf = idx => text.slice(0, idx).split("\n").length;
  for (const m of text.matchAll(callRe)) {
    const key = m[2];
    if (!key.includes(".")) continue; // every app key is namespaced; skips t("x") false positives
    if (!used.has(key)) used.set(key, []);
    used.get(key).push({ file: path.relative(root, file), line: lineOf(m.index), fallback: m[4] });
  }
  for (const m of text.matchAll(dynamicRe)) {
    dynamic.push(`${path.relative(root, file)}:${lineOf(m.index)}`);
  }
}

const missing = [...used.keys()].filter(k => !hasKey(k)).sort();

if (args.has("--defaults")) {
  const out = {};
  for (const key of missing) out[key] = (used.get(key).find(u => u.fallback) || {}).fallback || "";
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

if (args.has("--unused")) {
  const base = k => { for (const s of PLURAL_SUFFIXES) if (k.endsWith(s)) return k.slice(0, -s.length); return k; };
  const unused = [...enKeys.keys()].filter(k => !used.has(k) && !used.has(base(k))).sort();
  console.log(`Unused en.json keys (${unused.length}):`);
  for (const k of unused) console.log("  " + k);
  if (dynamic.length) console.log(`Calls with a computed key, check by hand (${dynamic.length}):\n  ` + dynamic.join("\n  "));
}

if (missing.length) {
  console.error(`Missing en.json keys (${missing.length}):`);
  for (const key of missing) {
    const where = used.get(key).map(u => `${u.file}:${u.line}`).join(", ");
    console.error(`  - ${key}  (${where})`);
  }
  process.exit(1);
}
console.log(`i18n keys OK: ${used.size} keys used in ${files.length} files, all present in en.json.`);
