// Befehlsprotokoll: alle Terminal-Befehle einer Sitzung (aus den execute-Werkzeugaufrufen).
import type { ToolCall } from "./protocol";

export interface CommandEntry {
  id: string;
  command: string;
  cwd?: string;
  status: string;
  exitCode?: number;
  at: number;
}

function exitCodeOf(call: ToolCall): number | undefined {
  const out = call.rawOutput as Record<string, unknown> | undefined;
  for (const k of ["exit_code", "exitCode", "ExitCode"]) {
    const v = out && typeof out === "object" ? out[k] : undefined;
    if (typeof v === "number") return v;
  }
  for (const c of call.content ?? []) {
    const text = (c as any)?.content?.text;
    const m = typeof text === "string" ? /exit(?:ed with)? code[:\s]+(-?\d+)/i.exec(text) : null;
    if (m) return Number(m[1]);
  }
  return undefined;
}

/** Nimmt ein tool_call/tool_call_update auf; liefert true, wenn sich das Protokoll geändert hat. */
export function recordCommand(log: Map<string, CommandEntry>, call: ToolCall, now = Date.now()): boolean {
  const prev = log.get(call.toolCallId);
  if (!prev && call.kind !== "execute") return false;
  const input = (call.rawInput ?? {}) as Record<string, unknown>;
  const command = String(input.CommandLine ?? input.command ?? prev?.command ?? call.title ?? "").trim();
  if (!command) return false;
  const cwd = (input.Cwd ?? input.cwd ?? prev?.cwd) as string | undefined;
  log.set(call.toolCallId, {
    id: call.toolCallId,
    command,
    cwd: cwd ? String(cwd) : undefined,
    status: call.status ?? prev?.status ?? "pending",
    exitCode: exitCodeOf(call) ?? prev?.exitCode,
    at: prev?.at ?? now,
  });
  return true;
}

export function commandLogMarkdown(title: string, entries: CommandEntry[], labels: { heading: string; empty: string; exit: string; failed: string }): string {
  const lines = [`# ${labels.heading}: ${title}`, ""];
  if (!entries.length) lines.push(`_${labels.empty}_`);
  for (const e of entries) {
    const time = new Date(e.at).toLocaleTimeString();
    const state = e.exitCode !== undefined ? `${labels.exit} ${e.exitCode}` : e.status === "failed" ? labels.failed : e.status;
    lines.push(`- **${time}** · ${state}${e.cwd ? ` · \`${e.cwd}\`` : ""}`, "", "  ```", ...e.command.split(/\r?\n/).map((l) => `  ${l}`), "  ```", "");
  }
  return lines.join("\n");
}
