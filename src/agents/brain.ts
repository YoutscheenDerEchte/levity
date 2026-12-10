// Liest agy's (undokumentierten) "brain"-Ordner und baut daraus den Agenten-Baum einer Sitzung.
//   ~/.gemini/antigravity-cli/brain/<conversationId>/.system_generated/
//     subagents/<subId>.json   → Unteragenten (rekursiv)
//     logs/transcript.jsonl    → Schritte, wächst live
//     messages/*.json          → an diesen Agenten zugestellte Nachrichten
// Alles defensiv: unbekannte oder fehlende Felder führen nie zu Fehlern, nur zu weniger Details.
// Vermessen mit agy 1.5.27 – siehe docs/acp-capabilities.md.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AgentMessage, AgentNode, AgentState, AgentStep } from "../shared/protocol";

export const MAX_STEPS = 60;
const MAX_TEXT = 1200;
const RUNNING_WINDOW_MS = 20_000;

export function defaultBrainRoot(home = os.homedir()): string {
  return path.join(home, ".gemini", "antigravity-cli", "brain");
}

const clip = (s: string, n = MAX_TEXT) => (s.length > n ? s.slice(0, n) + "…" : s);

/** agy speichert Werkzeug-Argumente als JSON-Strings ("\"C:\\\\x\""). Hier zurückverwandeln. */
export function decodeArgs(args: unknown): Record<string, unknown> {
  if (!args || typeof args !== "object") return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
    if (typeof v === "string") {
      try { out[k] = JSON.parse(v); } catch { out[k] = v; }
    } else out[k] = v;
  }
  return out;
}

/** Inhalt einer weitergeleiteten Nachricht aus einer SYSTEM_MESSAGE ziehen. */
function systemMessageText(content: string): { sender?: string; text: string } {
  const m = /\[Message\][^\n]*?sender=(\S+)[^\n]*?content=([\s\S]*?)(?:<\/SYSTEM_MESSAGE>|$)/.exec(content);
  if (m) return { sender: m[1], text: m[2].trim() };
  return { text: content.replace(/^[\s\S]*?<SYSTEM_MESSAGE>/, "").replace(/<\/SYSTEM_MESSAGE>[\s\S]*$/, "").trim() };
}

export interface TranscriptState {
  offset: number;
  rest: string;
  steps: AgentStep[];
  stepCount: number;
  tokens: { input: number; output: number; cache: number };
  model?: string;
  firstAt?: string;
  lastAt?: string;
  lastOpen: boolean; // letzter Schritt nicht abgeschlossen (status != DONE)
  /** Letzter Schritt ist eine fertige Modell-Antwort ohne Werkzeugaufrufe: der Agent hat seinen Durchlauf beendet. */
  turnDone?: boolean;
  /** Wie viele Schritte behalten werden (Replay: alle). */
  maxSteps?: number;
}

export function emptyTranscript(maxSteps?: number): TranscriptState {
  return { offset: 0, rest: "", steps: [], stepCount: 0, tokens: { input: 0, output: 0, cache: 0 }, lastOpen: false, maxSteps };
}

/** Wendet eine Transcript-Zeile auf den Zustand an. */
export function applyTranscriptLine(st: TranscriptState, line: any): void {
  if (!line || typeof line !== "object") return;
  const at: string | undefined = line.created_at;
  if (at) { st.firstAt ??= at; st.lastAt = at; }
  st.lastOpen = line.status !== undefined && line.status !== "DONE";
  st.turnDone = line.type === "PLANNER_RESPONSE" && line.status === "DONE" &&
    !(Array.isArray(line.tool_calls) && line.tool_calls.length > 0);
  if (typeof line.input_tokens === "number") st.tokens.input += line.input_tokens;
  if (typeof line.output_tokens === "number") st.tokens.output += line.output_tokens;
  if (typeof line.cache_read_tokens === "number") st.tokens.cache += line.cache_read_tokens;
  if (line.model) st.model = String(line.model);
  const idx = typeof line.step_index === "number" ? line.step_index : st.stepCount;
  const push = (s: AgentStep) => { st.steps.push(s); st.stepCount++; };

  if (line.type === "SYSTEM_MESSAGE" && typeof line.content === "string") {
    const { text } = systemMessageText(line.content);
    push({ index: idx, kind: "message", at, text: clip(text) });
  } else if (line.type === "PLANNER_RESPONSE") {
    if (typeof line.content === "string" && line.content.trim()) push({ index: idx, kind: "text", at, text: clip(line.content.trim()) });
    for (const tc of Array.isArray(line.tool_calls) ? line.tool_calls : []) {
      push({ index: idx, kind: "tool", at, tool: String(tc?.name ?? "tool"), args: decodeArgs(tc?.args) });
    }
  } else if (typeof line.content === "string" && line.content.trim()) {
    // Werkzeug-Ergebnis: Kopfzeilen "Created At/Completed At" entfernen
    const text = line.content.replace(/^(Created At|Completed At):.*\n?/gm, "").trim();
    push({ index: idx, kind: "result", at, text: clip(text, 600) });
  }
  const max = st.maxSteps ?? MAX_STEPS;
  if (st.steps.length > max) st.steps.splice(0, st.steps.length - max);
}

/** Liest neue Bytes einer JSONL-Datei ab dem gemerkten Offset (wächst nur an). */
export function readTranscriptIncremental(file: string, st: TranscriptState): TranscriptState {
  let size: number;
  try { size = fs.statSync(file).size; } catch { return st; }
  if (size < st.offset) st = emptyTranscript(st.maxSteps); // neu geschrieben → von vorn
  if (size === st.offset) return st;
  const fd = fs.openSync(file, "r");
  try {
    const len = size - st.offset;
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, st.offset);
    st.offset = size;
    const text = st.rest + buf.toString("utf8");
    const lines = text.split("\n");
    st.rest = lines.pop() ?? "";
    for (const l of lines) {
      const s = l.trim();
      if (!s) continue;
      try { applyTranscriptLine(st, JSON.parse(s)); } catch { /* halbe/kaputte Zeile ignorieren */ }
    }
  } finally {
    fs.closeSync(fd);
  }
  return st;
}

export interface SubagentRecord { id: string; typeName: string; role: string; rawState?: string; spawnStepIndex?: number }

export function readSubagents(dir: string): SubagentRecord[] {
  let files: string[];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")); } catch { return []; }
  const out: SubagentRecord[] = [];
  for (const f of files) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      const id = String(j.conversationId ?? f.replace(/\.json$/, ""));
      out.push({
        id,
        typeName: String(j.subagentDescriptor?.typeName ?? "agent"),
        role: String(j.subagentDescriptor?.role ?? j.subagentDescriptor?.typeName ?? "Subagent"),
        rawState: j.state ? String(j.state) : undefined,
        spawnStepIndex: typeof j.spawnStepIndex === "number" ? j.spawnStepIndex : undefined,
      });
    } catch { /* ignorieren */ }
  }
  return out.sort((a, b) => (a.spawnStepIndex ?? 0) - (b.spawnStepIndex ?? 0));
}

export interface MessageRecord extends AgentMessage {
  toolCallId?: string; toolName?: string; prompt?: string;
  model?: string; workspace?: string; // Model/Workspace des invoke_subagent-Aufrufs
}

export function readMessages(dir: string): MessageRecord[] {
  let files: string[];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "read.json"); } catch { return []; }
  const out: MessageRecord[] = [];
  for (const f of files) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      const tc = j.sourceMetadata?.tool?.toolCall;
      let a: Record<string, unknown> = {};
      if (tc?.argumentsJson) { try { a = JSON.parse(tc.argumentsJson) ?? {}; } catch { /* egal */ } }
      const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
      out.push({
        id: String(j.id ?? f),
        from: String(j.sender ?? ""),
        to: String(j.recipient ?? ""),
        title: j.renderDetails?.messageTitle,
        text: clip(String(j.content ?? "")),
        at: String(j.timestamp ?? ""),
        toolCallId: tc?.id,
        toolName: tc?.name,
        prompt: str(a.Prompt),
        model: str(a.Model),
        workspace: str(a.Workspace),
      });
    } catch { /* ignorieren */ }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

export function mapState(raw: string | undefined, lastAt: string | undefined, lastOpen: boolean, now = Date.now(), turnDone = false): AgentState {
  const r = (raw ?? "").toUpperCase();
  if (/FAIL|ERROR/.test(r)) return "failed";
  if (/KILL/.test(r)) return "killed";
  if (/DEAD|TERMINAT|DONE|COMPLETE|FINISH|STOP/.test(r)) return "done";
  // agy lässt Unteragenten dauerhaft auf ALIVE; das Ende erkennt man an der letzten Transcript-Zeile.
  if (turnDone && !lastOpen) return r.includes("ALIVE") ? "idle" : "done";
  const recent = lastAt ? now - new Date(lastAt).getTime() < RUNNING_WINDOW_MS : false;
  if (lastOpen || recent) return "running";
  return r.includes("ALIVE") ? "idle" : "unknown";
}

/**
 * Liest den Baum ab der Hauptsitzung. Transcript-Zustände werden in `cache` gehalten,
 * damit bei jedem Aufruf nur neue Zeilen gelesen werden.
 */
export class BrainReader {
  private cache = new Map<string, TranscriptState>();

  constructor(readonly root: string = defaultBrainRoot(), private readonly maxSteps?: number) {}

  private sys(id: string, ...p: string[]): string {
    return path.join(this.root, id, ".system_generated", ...p);
  }

  exists(sessionId: string): boolean {
    return fs.existsSync(path.join(this.root, sessionId));
  }

  private transcript(id: string): TranscriptState {
    const st = readTranscriptIncremental(this.sys(id, "logs", "transcript.jsonl"), this.cache.get(id) ?? emptyTranscript(this.maxSteps));
    this.cache.set(id, st);
    return st;
  }

  readTree(sessionId: string, opts: { rootBusy?: boolean; rootTitle?: string; now?: number } = {}): AgentNode[] {
    const now = opts.now ?? Date.now();
    const nodes: AgentNode[] = [];
    const rootT = this.transcript(sessionId);
    nodes.push({
      id: sessionId, parentId: null, typeName: "main", role: opts.rootTitle ?? "Main agent",
      state: opts.rootBusy ? "running" : "idle",
      startedAt: rootT.firstAt, lastActivityAt: rootT.lastAt, model: rootT.model,
      tokens: { ...rootT.tokens }, stepCount: rootT.stepCount, steps: [...rootT.steps],
      messages: readMessages(this.sys(sessionId, "messages")).map(stripMsg),
    });
    const seen = new Set([sessionId]);
    const walk = (parentId: string, depth: number) => {
      if (depth > 6) return; // Schutz vor Zyklen/Tiefe
      for (const sub of readSubagents(this.sys(parentId, "subagents"))) {
        if (seen.has(sub.id)) continue;
        seen.add(sub.id);
        const t = this.transcript(sub.id);
        const msgs = readMessages(this.sys(sub.id, "messages"));
        const spawn = msgs.find((m) => m.toolName === "invoke_subagent" && m.from === parentId) ?? msgs.find((m) => m.toolCallId);
        nodes.push({
          id: sub.id, parentId, toolCallId: spawn?.toolCallId,
          typeName: sub.typeName, role: sub.role,
          state: mapState(sub.rawState, t.lastAt, t.lastOpen, now, t.turnDone), rawState: sub.rawState,
          prompt: spawn?.prompt ?? spawn?.text,
          requestedModel: spawn?.model, workspaceMode: spawn?.workspace,
          startedAt: t.firstAt ?? spawn?.at, lastActivityAt: t.lastAt, model: t.model,
          tokens: { ...t.tokens }, stepCount: t.stepCount, steps: [...t.steps],
          messages: msgs.map(stripMsg),
        });
        walk(sub.id, depth + 1);
      }
    };
    walk(sessionId, 0);
    return nodes;
  }
}

function stripMsg(m: MessageRecord): AgentMessage {
  return { id: m.id, from: m.from, to: m.to, title: m.title, text: m.text, at: m.at };
}
