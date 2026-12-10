// Agent Studio: eigene Subagent-Definitionen lesen und schreiben (Markdown mit YAML-Kopf) und Team-Vorlagen.
// Format laut antigravity.google/docs/subagents: .agents/agents/<name>.md bzw. ~/.gemini/config/agents/<name>.md
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StudioAgent, TeamPreset } from "../shared/protocol";
import { parseFrontmatter } from "./definitions";

export const AGENT_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
export const DEFINITION_MODELS = ["inherit", "flash", "pro"] as const;
export const COMMAND_POLICIES = ["sandbox", "auto", "eager", "off"] as const;
export const KNOWN_TOOLS = ["read_file", "edit_file", "write_file", "run_command", "send_message"];

export function agentDir(scope: StudioAgent["scope"], workspace: string | undefined, home = os.homedir()): string | undefined {
  if (scope === "global") return path.join(home, ".gemini", "config", "agents");
  return workspace ? path.join(workspace, ".agents", "agents") : undefined;
}

/** YAML-Wert: einfache Wörter ohne Anführungszeichen, sonst JSON-String (gültiges YAML). */
function yamlValue(s: string): string {
  return /^[A-Za-z][\w .,()/-]*$/.test(s) && !/^(true|false|null|yes|no|on|off)$/i.test(s) && !/[:#]/.test(s) ? s : JSON.stringify(s);
}

export function agentToMarkdown(a: StudioAgent): string {
  const head = [`name: ${yamlValue(a.name)}`, `description: ${yamlValue(a.description.replace(/\s+/g, " ").trim())}`];
  if (a.model !== "inherit") head.push(`model: ${a.model}`);
  if (a.tools.length) head.push("tools:", ...a.tools.map((t) => `  - ${yamlValue(t)}`));
  if (!a.subagent) head.push("subagent: false");
  if (!a.mainAgent) head.push("mainAgent: false");
  if (a.commandExecutionPolicy !== "sandbox") head.push(`commandExecutionPolicy: ${a.commandExecutionPolicy}`);
  return `---\n${head.join("\n")}\n---\n\n${a.body.trim()}\n`;
}

export function agentFromMarkdown(md: string, file: string, scope: StudioAgent["scope"]): StudioAgent {
  const { data, body } = parseFrontmatter(md);
  const str = (v: unknown) => (Array.isArray(v) ? v.join(" ") : typeof v === "string" ? v : "");
  const model = str(data.model);
  const policy = str(data.commandExecutionPolicy);
  const tools = Array.isArray(data.tools) ? data.tools : str(data.tools) ? [str(data.tools)] : [];
  const fileName = path.basename(file).toLowerCase() === "agent.md" ? path.basename(path.dirname(file)) : path.basename(file, ".md");
  return {
    name: str(data.name) || fileName,
    description: str(data.description),
    model: (DEFINITION_MODELS as readonly string[]).includes(model) ? (model as StudioAgent["model"]) : "inherit",
    tools,
    subagent: data.subagent !== false,
    mainAgent: data.mainAgent !== false,
    commandExecutionPolicy: (COMMAND_POLICIES as readonly string[]).includes(policy) ? (policy as StudioAgent["commandExecutionPolicy"]) : "sandbox",
    body: body.trim(),
    scope,
    path: file,
  };
}

/** Alle eigenen Agenten: <dir>/<name>.md und <dir>/<name>/agent.md, erst Arbeitsbereich, dann global. */
export function listStudioAgents(workspace: string | undefined, home = os.homedir()): StudioAgent[] {
  const out: StudioAgent[] = [];
  for (const scope of ["workspace", "global"] as const) {
    const dir = agentDir(scope, workspace, home);
    if (!dir) continue;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const file = e.isDirectory() ? path.join(dir, e.name, "agent.md") : e.name.toLowerCase().endsWith(".md") ? path.join(dir, e.name) : undefined;
      if (!file) continue;
      try { out.push(agentFromMarkdown(fs.readFileSync(file, "utf8"), file, scope)); } catch { /* fehlt oder unlesbar */ }
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function validateAgent(a: StudioAgent): string | undefined {
  if (!AGENT_NAME_RE.test(a.name)) return "Use letters, digits, - and _ for the name (no spaces).";
  if (!a.description.trim()) return "The description is required – agy uses it to decide when to delegate.";
  if (!a.body.trim()) return "Write instructions for the agent.";
  return undefined;
}

/** Auftrag an den Hauptagenten: die Mitglieder einer Team-Vorlage parallel starten. */
export function teamPrompt(team: TeamPreset, task: string): string {
  const lines = team.members.map((m, i) => {
    const model = m.model && m.model !== "inherit" ? `, Model: ${m.model}` : "";
    return `${i + 1}. Subagent type "${m.agent}"${model} – ${m.brief.trim() || "work on your part of the task"}`;
  });
  return [
    `Work on this task as the team "${team.name}":`,
    "",
    task.trim(),
    "",
    "Start these subagents in parallel with invoke_subagent, each with its own brief:",
    ...lines,
    "",
    "Give every subagent the context it needs. Wait for all of them, then check and combine their results into one answer.",
  ].join("\n");
}
