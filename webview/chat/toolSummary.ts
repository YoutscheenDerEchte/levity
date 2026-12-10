// Reine Hilfsfunktionen für die Darstellung von Werkzeugaufrufen (ohne DOM, testbar).
import type { ToolCall, ToolCallContent } from "../../src/shared/protocol";

export function fileName(p: string): string {
  const s = p.replace(/^\/([A-Za-z]:)/, "$1").replace(/\\/g, "/");
  return s.slice(s.lastIndexOf("/") + 1) || s;
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

const KIND_LABEL: Record<string, string> = {
  execute: "Run", edit: "Edit", read: "Read", search: "Search", fetch: "Fetch",
  delete: "Delete", move: "Move", think: "Think",
};
const KIND_ICON: Record<string, string> = {
  execute: "terminal", edit: "edit", read: "eye", search: "search", fetch: "globe", delete: "x", move: "file", think: "brain",
};

function prettyName(name?: string): string | undefined {
  if (!name) return undefined;
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function toolSummary(call: ToolCall): { label: string; detail: string; icon: string } {
  const kind = call.kind ?? "other";
  const input = (call.rawInput ?? {}) as Record<string, any>;
  let label = KIND_LABEL[kind] ?? prettyName(call.name) ?? "Tool";
  if (call.name === "write_file" && kind === "edit") label = "Write";
  let detail = call.title ?? "";
  if (kind === "execute") detail = String(input.CommandLine ?? input.command ?? call.title ?? "");
  else if (call.locations?.[0]?.path) detail = fileName(call.locations[0].path);
  else if (input.Path || input.path) detail = fileName(String(input.Path ?? input.path));
  return { label, detail, icon: KIND_ICON[kind] ?? "bolt" };
}

export function inputText(call: ToolCall): string | undefined {
  const input = call.rawInput as Record<string, any> | undefined;
  if (!input || typeof input !== "object") return input ? String(input) : undefined;
  if (call.kind === "execute") return String(input.CommandLine ?? input.command ?? "");
  const { Content: _c, content: _c2, toolSummary: _s, WaitMsBeforeAsync: _w, ...rest } = input;
  const keys = Object.keys(rest);
  if (!keys.length) return undefined;
  if (keys.length === 1) return String(rest[keys[0]]);
  return JSON.stringify(rest, null, 2);
}

export function outputText(call: ToolCall): string | undefined {
  const texts = (call.content ?? [])
    .filter((c: ToolCallContent) => c.type === "content" && !!(c as any).content?.text)
    .map((c) => (c as any).content.text as string);
  if (texts.length) return texts.join("\n");
  const raw = call.rawOutput as any;
  if (typeof raw === "string") return raw;
  if (raw && typeof raw.output === "string") return raw.output;
  return undefined;
}

export function diffs(call: ToolCall): { path: string; oldText?: string | null; newText: string }[] {
  return (call.content ?? []).filter((c) => c.type === "diff") as any;
}
