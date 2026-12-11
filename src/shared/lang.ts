// Sprachen der Oberfläche. Reiner Code ohne vscode, damit er testbar bleibt.

/** Unterstützte Sprachen, Kennungen wie bei VS-Code-Sprachpaketen. */
export const LANGUAGES = ["en", "de", "es", "zh-cn"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Name der Sprache in ihr selbst, für die Auswahl in den Einstellungen. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English", de: "Deutsch", es: "Español", "zh-cn": "简体中文",
};

/**
 * Wählt die Sprache: die Einstellung, sonst die VS-Code-Sprache, sonst Englisch.
 * Regionale Varianten ("es-MX") nehmen die Grundsprache; traditionelles Chinesisch ("zh-tw", "zh-hk")
 * bleibt bei Englisch, weil es nur vereinfachtes Chinesisch gibt.
 */
export function resolveLanguage(setting: string | undefined, vscodeLanguage: string | undefined): Language {
  const pick = (raw: string | undefined): Language | undefined => {
    const l = (raw ?? "").trim().toLowerCase().replace(/_/g, "-");
    if (!l || l === "auto") return undefined;
    if ((LANGUAGES as readonly string[]).includes(l)) return l as Language;
    if (l === "zh" || l === "zh-hans" || l === "zh-sg") return "zh-cn";
    if (l.startsWith("zh")) return undefined;
    const base = l.split("-")[0];
    return (LANGUAGES as readonly string[]).includes(base) ? (base as Language) : undefined;
  };
  return pick(setting) ?? pick(vscodeLanguage) ?? "en";
}

/** Setzt {0}, {1} … ein, wie vscode.l10n.t. */
export function format(message: string, args: readonly unknown[]): string {
  return message.replace(/\{(\d+)\}/g, (m, i: string) => (Number(i) < args.length ? String(args[Number(i)]) : m));
}
