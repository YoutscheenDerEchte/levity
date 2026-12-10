// Kompatibilität mit agy's brain-Ordner (~/.gemini/antigravity-cli/brain/<id>/.system_generated/).
// Der Ordner ist NICHT offiziell dokumentiert. Levity liest ihn für Unteragenten, Agenten-Karte und Schwarm.
// Ein agy-Update kann die Struktur ändern – darum hier zentral:
//   1. Versionsprüfung: getestet ist BRAIN_TESTED_VERSION; andere Versionen gelten als "ungetestet".
//   2. Strukturprüfung: vorhandene Dateien müssen die erwarteten Felder haben. Sonst "nicht verfügbar":
//      Die Agenten-Ansichten werden ausgeblendet, statt Fehler zu werfen.
import fs from "node:fs";
import path from "node:path";
import type { AgentSupport } from "../shared/protocol";

export const BRAIN_TESTED_VERSION = "1.5.27";
/** Versionen mit gleicher Haupt- und Nebennummer behandeln wir als kompatibel. */
const TESTED_LINE = BRAIN_TESTED_VERSION.split(".").slice(0, 2).join(".");

export function versionStatus(agyVersion: string | undefined): "tested" | "untested" {
  if (!agyVersion) return "untested";
  return agyVersion.split(".").slice(0, 2).join(".") === TESTED_LINE ? "tested" : "untested";
}

function firstJsonLine(file: string): any | undefined {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(64 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const line = buf.subarray(0, n).toString("utf8").split(/\r?\n/).find((l) => l.trim());
    return line ? JSON.parse(line) : undefined;
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function readJson(file: string): any | undefined {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return undefined; }
}

/**
 * Prüft die Struktur für eine Sitzung. "empty" = (noch) nichts da, das ist normal bei neuen Sitzungen.
 * "unknown" = Dateien da, aber nicht im erwarteten Format → Ansichten ausblenden.
 */
export function checkLayout(root: string, sessionId: string): { layout: "ok" | "empty" | "unknown"; reason?: string } {
  const sys = path.join(root, sessionId, ".system_generated");
  if (!fs.existsSync(sys)) return { layout: "empty" };

  const transcript = path.join(sys, "logs", "transcript.jsonl");
  if (fs.existsSync(transcript)) {
    const first = firstJsonLine(transcript);
    if (first !== undefined && (typeof first !== "object" || first === null || !("step_index" in first) || !("type" in first))) {
      return { layout: "unknown", reason: "transcript.jsonl: unexpected format" };
    }
  }

  const subDir = path.join(sys, "subagents");
  let subFiles: string[] = [];
  try { subFiles = fs.readdirSync(subDir).filter((f) => f.endsWith(".json")); } catch { /* keine Unteragenten */ }
  if (subFiles.length) {
    const recognized = subFiles.some((f) => {
      const j = readJson(path.join(subDir, f));
      return j && typeof j === "object" && "conversationId" in j && typeof j.subagentDescriptor === "object";
    });
    if (!recognized) return { layout: "unknown", reason: "subagents/*.json: unexpected format" };
  }

  const members = path.join(sys, "swarm", "members.json");
  if (fs.existsSync(members)) {
    const j = readJson(members);
    if (j !== undefined && (typeof j?.members !== "object" || j.members === null)) {
      return { layout: "unknown", reason: "swarm/members.json: unexpected format" };
    }
  }
  return { layout: "ok" };
}

/** Gesamturteil aus Version, Struktur und wiederholten Lesefehlern. */
export function agentSupport(agyVersion: string | undefined, layout: { layout: string; reason?: string }, readErrors: number): AgentSupport {
  const base = { testedWith: BRAIN_TESTED_VERSION, agyVersion };
  if (layout.layout === "unknown") return { ...base, status: "unavailable", reason: layout.reason };
  if (readErrors >= 3) return { ...base, status: "unavailable", reason: "repeated read errors" };
  return { ...base, status: versionStatus(agyVersion) === "tested" ? "ok" : "untested" };
}
