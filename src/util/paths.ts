// agy liefert Pfade gemischt: "C:\\a\\b", "C:/a/b" und "/C:/a/b". Hier wird alles vereinheitlicht.

/** "/C:/x" → "C:/x"; file:-URIs werden dekodiert; sonst unverändert. */
export function normalizeAgyPath(p: string): string {
  let s = p.trim();
  if (/^file:\/\//i.test(s)) {
    s = decodeURIComponent(s.replace(/^file:\/\//i, ""));
  }
  if (/^\/[A-Za-z]:[\\/]/.test(s)) s = s.slice(1);
  return s;
}

/** Vergleichbarer Schlüssel (Windows: Groß-/Kleinschreibung egal, Slashes vereinheitlicht). */
export function pathKey(p: string | undefined): string {
  if (!p) return "";
  let s = normalizeAgyPath(p).replace(/\\/g, "/").replace(/\/+$/, "");
  if (/^[A-Za-z]:\//.test(s)) s = s.toLowerCase();
  return s;
}

export function baseName(p: string): string {
  const s = normalizeAgyPath(p).replace(/\\/g, "/");
  return s.slice(s.lastIndexOf("/") + 1) || s;
}

/** Zerlegt "file:///C:/a.ts#L12" bzw. "...#L12-L20" in Pfad + Zeile. */
export function parseFileLink(href: string): { path: string; line?: number } {
  const [raw, hash] = href.split("#");
  const m = hash ? /^L(\d+)/.exec(hash) : null;
  return { path: normalizeAgyPath(raw), line: m ? parseInt(m[1], 10) : undefined };
}
