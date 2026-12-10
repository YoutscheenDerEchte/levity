// Pfade relativ zum Arbeitsordner anzeigen (voller Pfad bleibt für Tooltips).
let root = "";

function norm(p: string): string {
  return p.replace(/^file:\/\/\/?/i, "").replace(/^\/([A-Za-z]:)/, "$1").replace(/\\/g, "/");
}

export function setWorkspaceRoot(r: string | undefined | null): void {
  root = r ? norm(r).replace(/\/+$/, "") : "";
}

/** Kürzt einen Pfad im Arbeitsordner auf den relativen Teil; sonst unverändert (normalisiert). */
export function relPath(p: string, base: string = root): string {
  const s = norm(p);
  if (!base) return s;
  const b = norm(base).replace(/\/+$/, "");
  const win = /^[A-Za-z]:/.test(b);
  const hay = win ? s.toLowerCase() : s;
  const needle = win ? b.toLowerCase() : b;
  if (hay === needle) return ".";
  if (hay.startsWith(needle + "/")) return s.slice(b.length + 1);
  return s;
}

/** Ersetzt alle absoluten Vorkommen des Arbeitsordners in einem Text durch relative Pfade. */
export function relText(text: string, base: string = root): string {
  if (!base || !text) return text;
  const b = norm(base).replace(/\/+$/, "");
  const variants = new Set([b, b.replace(/\//g, "\\"), "/" + b]);
  let out = text;
  for (const v of variants) {
    const esc = v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(esc + "[\\\\/]", /^[A-Za-z]:/.test(b) ? "gi" : "g"), "");
  }
  return out;
}
