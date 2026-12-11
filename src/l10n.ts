import * as vscode from "vscode";
import fs from "node:fs";
import path from "node:path";
import { format, Language, resolveLanguage } from "./shared/lang";

// Übersetzung für den Host. Anders als vscode.l10n folgt sie der Einstellung levity.language,
// damit Levity eine andere Sprache sprechen kann als VS Code selbst.

let root = "";
const cache = new Map<string, Record<string, string>>();

export function initL10n(extensionPath: string): void { root = extensionPath; }

export function uiLanguage(): Language {
  return resolveLanguage(vscode.workspace.getConfiguration("levity").get<string>("language"), vscode.env.language);
}

function load(file: string): Record<string, string> {
  let t = cache.get(file);
  if (!t) {
    try { t = JSON.parse(fs.readFileSync(path.join(root, "l10n", file), "utf8")) as Record<string, string>; } catch { t = {}; }
    cache.set(file, t);
  }
  return t;
}

/** Übersetzt einen englischen Text des Hosts; {0} … werden eingesetzt. */
export function tr(message: string, ...args: unknown[]): string {
  const lang = uiLanguage();
  const text = lang === "en" ? message : load(`bundle.l10n.${lang}.json`)[message] ?? message;
  return format(text, args);
}

/** Tabelle für die Webviews in der aktuellen Sprache. */
export function webviewStrings(lang: Language = uiLanguage()): Record<string, string> {
  return lang === "en" ? {} : load(`webview/${lang}.json`);
}

/** Skript, das die Tabelle in eine Webview legt (vor dem Hauptskript ausführen). */
export function i18nScript(lang: Language = uiLanguage()): string {
  const json = JSON.stringify({ lang, strings: webviewStrings(lang) })
    .replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `window.__LEVITY_I18N__=${json};`;
}
