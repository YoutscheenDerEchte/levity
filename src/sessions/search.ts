// Volltextsuche über den Inhalt der Sitzungen (agy's Transcripts im brain-Ordner), nicht nur über die Titel.
import fs from "node:fs";
import path from "node:path";

export interface SearchHit { sessionId: string; snippet: string }

const MAX_BYTES = 8 * 1024 * 1024;
const RADIUS = 48;

/** Ausschnitt um die Fundstelle, Zeilenumbrüche zu Leerzeichen. */
export function snippetAround(text: string, idx: number, len: number): string {
  // wenig Text davor, damit der Treffer auch in der schmalen Seitenleiste sichtbar bleibt
  const from = Math.max(0, idx - Math.round(RADIUS / 2));
  const to = Math.min(text.length, idx + len + RADIUS);
  return `${from > 0 ? "…" : ""}${text.slice(from, to).replace(/\s+/g, " ").trim()}${to < text.length ? "…" : ""}`;
}

/** Erste Fundstelle in Nutzer- und Agententexten einer Transcript-Datei. */
export function searchTranscript(jsonl: string, query: string): string | undefined {
  const q = query.toLowerCase();
  for (const line of jsonl.split("\n")) {
    if (!line.trim() || !line.toLowerCase().includes(q)) continue; // schnelle Vorprüfung
    let o: any;
    try { o = JSON.parse(line); } catch { continue; }
    if (o?.type !== "USER_INPUT" && o?.type !== "PLANNER_RESPONSE") continue;
    const text = typeof o.content === "string" ? o.content.replace(/<\/?USER_REQUEST>/g, "") : "";
    const i = text.toLowerCase().indexOf(q);
    if (i >= 0) return snippetAround(text, i, q.length);
  }
  return undefined;
}

export function searchSessions(brainRoot: string, sessionIds: string[], query: string, limit = 50): SearchHit[] {
  const q = query.trim();
  if (q.length < 3) return [];
  const hits: SearchHit[] = [];
  for (const id of sessionIds) {
    if (hits.length >= limit) break;
    const file = path.join(brainRoot, id, ".system_generated", "logs", "transcript.jsonl");
    let text: string;
    try {
      const st = fs.statSync(file);
      if (st.size > MAX_BYTES) {
        // Sehr lange Sitzungen: nur den Anfang durchsuchen (dort steht meist der Auftrag)
        const buf = Buffer.alloc(MAX_BYTES);
        const fd = fs.openSync(file, "r");
        try { fs.readSync(fd, buf, 0, MAX_BYTES, 0); } finally { fs.closeSync(fd); }
        text = buf.toString("utf8");
      } else text = fs.readFileSync(file, "utf8");
    } catch { continue; }
    const snippet = searchTranscript(text, q);
    if (snippet) hits.push({ sessionId: id, snippet });
  }
  return hits;
}
