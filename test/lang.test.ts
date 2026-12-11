import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { format, LANGUAGES, resolveLanguage } from "../src/shared/lang";

const root = path.resolve(import.meta.dirname, "..");
const json = (p: string): Record<string, string> => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
const holes = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join(",");

function sources(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sources(p, out); else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}
function literalKeys(dir: string, fn: string): Set<string> {
  const re = new RegExp(`\\b${fn}\\(\\s*("(?:[^"\\\\]|\\\\.)*")`, "g");
  const keys = new Set<string>();
  for (const f of sources(path.join(root, dir))) for (const m of fs.readFileSync(f, "utf8").matchAll(re)) keys.add(JSON.parse(m[1]));
  return keys;
}

test("resolveLanguage: Einstellung vor VS-Code-Sprache, Ersatz und Englisch als Rückfall", () => {
  assert.equal(resolveLanguage("auto", "de"), "de");
  assert.equal(resolveLanguage(undefined, "es"), "es");
  assert.equal(resolveLanguage("es", "de"), "es");
  assert.equal(resolveLanguage("auto", "fr"), "en");
  assert.equal(resolveLanguage("auto", "es-MX"), "es");
  assert.equal(resolveLanguage("auto", "zh-tw"), "en");
  assert.equal(resolveLanguage("auto", "zh-CN"), "zh-cn");
  assert.equal(resolveLanguage("auto", "ru"), "en");
  assert.equal(resolveLanguage("xx", "zh-cn"), "zh-cn");
});

test("format setzt Platzhalter ein", () => {
  assert.equal(format("{0} of {1}", [1, 2]), "1 of 2");
  assert.equal(format("{0} {2}", ["a"]), "a {2}");
});

test("jeder benutzte Text hat einen Eintrag (Deutsch ist die Referenz)", () => {
  const web = json("l10n/webview/de.json"), host = json("l10n/bundle.l10n.de.json");
  assert.deepEqual([...literalKeys("webview", "t")].filter((k) => !(k in web)), []);
  assert.deepEqual([...literalKeys("src", "tr")].filter((k) => !(k in host)), []);
});

for (const lang of LANGUAGES.filter((l) => l !== "en")) {
  test(`Sprachdateien vollständig: ${lang}`, () => {
    for (const [file, ref] of [[`l10n/webview/${lang}.json`, "l10n/webview/de.json"], [`l10n/bundle.l10n.${lang}.json`, "l10n/bundle.l10n.de.json"], [`package.nls.${lang}.json`, "package.nls.json"]]) {
      const t = json(file), r = json(ref);
      assert.deepEqual(Object.keys(t).filter((k) => !(k in r)), [], `${file}: überzählig`);
      assert.deepEqual(Object.keys(r).filter((k) => !(k in t)), [], `${file}: fehlt`);
      for (const k of Object.keys(r)) {
        assert.ok(t[k].trim(), `${file}: leer bei ${k}`);
        assert.equal(holes(t[k]), holes(ref.startsWith("package.nls") ? r[k] : k), `${file}: Platzhalter bei ${k}`);
      }
    }
  });
}
