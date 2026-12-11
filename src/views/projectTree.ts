// Projektansicht (Baum in der Levity-Seitenleiste): Regeln, Agenten & Teams, Skills, MCP/Plugins/Konfiguration,
// das agy-Projekt und alle Sitzungen des Arbeitsbereichs samt Gehirn-Ordner (Protokolle, Subagenten, Schritt-Ausgaben).
import * as vscode from "vscode";
import fs from "node:fs";
import path from "node:path";
import type { SessionListItem, StudioSummary, ToolsState } from "../shared/protocol";
import { BrainReader } from "../agents/brain";
import { agentMarkdown, findAgyProject, findCustomizations, readBrainContents, type ProjectFile } from "../agents/project";

export const TRANSCRIPT_SCHEME = "levity-brain";

export interface ProjectDeps {
  workspace: () => string | undefined;
  brainRoot: () => string;
  sessions: () => SessionListItem[];
  studio: () => StudioSummary;
  tools: () => ToolsState | undefined;
}

type Node =
  | { kind: "group"; id: string; label: string; icon: string; description?: string; tooltip?: string; children: () => Node[]; expanded?: boolean }
  | { kind: "file"; id: string; file: ProjectFile; icon?: string }
  | { kind: "info"; id: string; label: string; description?: string; tooltip?: string; icon?: string; command?: vscode.Command; contextValue?: string }
  | { kind: "team"; id: string; teamId: string; label: string; members: string[] }
  | { kind: "agent"; id: string; path: string; label: string; description: string; tooltip: string }
  | { kind: "session"; id: string; sessionId: string; title: string; updatedAt?: string; busy: boolean; open: boolean }
  | { kind: "transcript"; id: string; sessionId: string; agentId: string; title: string; label: string; description?: string; icon: string };

export type ProjectNode = Node;

const t = vscode.l10n.t;

function ago(iso?: string): string {
  const ms = iso ? Date.now() - Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return "";
  const min = Math.round(ms / 60000);
  if (min < 1) return t("just now");
  if (min < 60) return t("{0} min ago", min);
  const h = Math.round(min / 60);
  if (h < 24) return t("{0} h ago", h);
  return new Date(iso!).toLocaleDateString();
}

export class ProjectTree implements vscode.TreeDataProvider<Node>, vscode.TextDocumentContentProvider {
  private readonly emitter = new vscode.EventEmitter<Node | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  private readonly docEmitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.docEmitter.event;
  private timer?: ReturnType<typeof setTimeout>;
  private lastSessionsKey = "";

  constructor(private readonly deps: ProjectDeps) {}

  /** Neu zeichnen, gebündelt (viele Ereignisse kommen kurz hintereinander). */
  refresh(now = false): void {
    if (this.timer) clearTimeout(this.timer);
    if (now) { this.emitter.fire(undefined); return; }
    this.timer = setTimeout(() => { this.timer = undefined; this.emitter.fire(undefined); }, 700);
  }

  /** Nur neu zeichnen, wenn sich Sitzungen, MCP-Server oder Plugins geändert haben (der Manager meldet sehr oft Änderungen). */
  sessionsMaybeChanged(): void {
    const tools = this.deps.tools();
    const key = this.projectSessions().map((s) => `${s.sessionId}:${s.title}:${s.updatedAt}:${s.busy}`).join("|") +
      `#${tools?.mcp.map((m) => `${m.name}${m.disabled ? "-" : "+"}`).join(",")}#${tools?.plugins.map((p) => `${p.name}${p.enabled ? "+" : "-"}`).join(",")}`;
    if (key === this.lastSessionsKey) return;
    this.lastSessionsKey = key;
    this.refresh();
  }

  dispose(): void { if (this.timer) clearTimeout(this.timer); this.emitter.dispose(); this.docEmitter.dispose(); }

  private projectSessions(): SessionListItem[] {
    const ws = this.deps.workspace();
    const key = (p?: string) => (p ?? "").replace(/^\/([A-Za-z]:)/, "$1").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
    return this.deps.sessions().filter((s) => s.open || (!!ws && key(s.cwd) === key(ws)));
  }

  // ---------- Baum ----------

  getChildren(node?: Node): Node[] {
    if (!node) return this.roots();
    return node.kind === "group" ? node.children() : node.kind === "session" ? this.sessionChildren(node) : [];
  }

  private roots(): Node[] {
    const ws = this.deps.workspace();
    const c = findCustomizations(ws);
    const studio = this.deps.studio();
    const tools = this.deps.tools();
    const sessions = this.projectSessions();
    const project = findAgyProject(ws);
    const file = (f: ProjectFile, icon?: string): Node => ({ kind: "file", id: `file:${f.path}`, file: f, icon });
    const count = (n: number) => (n ? String(n) : undefined);
    const roots: Node[] = [];

    roots.push({
      kind: "group", id: "grp:rules", label: t("Rules & instructions"), icon: "law", description: count(c.rules.length),
      tooltip: t("GEMINI.md and AGENTS.md from this folder up to the repository root, .agents/rules and global rules. agy always applies them."),
      children: () => c.rules.length ? c.rules.map((f) => file(f)) : [{
        kind: "info", id: "rules:none", label: t("No rules yet – create AGENTS.md"), icon: "add",
        tooltip: t("Rules tell agy how to work in this project: conventions, commands, things to avoid."),
        command: ws ? { command: "levity.project.createRules", title: "" } : undefined,
      }],
    });

    roots.push({
      kind: "group", id: "grp:agents", label: t("Agents & teams"), icon: "organization", description: count(studio.agents.length + studio.teams.length), expanded: true,
      children: () => [
        ...studio.teams.map((x): Node => ({ kind: "team", id: `team:${x.id}`, teamId: x.id, label: x.name, members: x.members })),
        ...studio.agents.map((a): Node => ({
          kind: "agent", id: `agent:${a.path}`, path: a.path, label: a.name,
          description: [a.scope === "global" ? t("global") : t("project"), a.model !== "inherit" ? a.model : ""].filter(Boolean).join(" · "),
          tooltip: `${a.description}\n\n${a.path}`,
        })),
        { kind: "info", id: "agents:new", label: t("New agent…"), icon: "add", command: { command: "levity.openStudio", title: "", arguments: [{ tab: "agents", create: true }] } },
      ],
    });

    const skillCount = c.skills.length + c.workflows.length;
    roots.push({
      kind: "group", id: "grp:skills", label: t("Skills & workflows"), icon: "mortar-board", description: count(skillCount),
      tooltip: t("Skills (skills/<name>/SKILL.md) agy loads on demand, and workflows."),
      children: () => skillCount
        ? [...c.skills.map((f) => file(f, "mortar-board")), ...c.workflows.map((f) => file(f, "list-ordered"))]
        : [{ kind: "info", id: "skills:none", label: t("No skills in this project"), icon: "info" }],
    });

    const mcp = tools?.mcp ?? [];
    const plugins = tools?.plugins ?? [];
    roots.push({
      kind: "group", id: "grp:tools", label: t("MCP, plugins & config"), icon: "plug", description: count(mcp.length + plugins.length),
      children: () => [
        ...mcp.map((s): Node => ({ kind: "info", id: `mcp:${s.name}`, label: s.name, icon: s.disabled ? "debug-disconnect" : "plug",
          description: [s.type, s.disabled ? t("disabled") : ""].filter(Boolean).join(" · "), tooltip: s.target })),
        ...plugins.map((p): Node => ({ kind: "info", id: `plugin:${p.name}`, label: p.name, icon: "extensions",
          description: [p.version, p.enabled ? "" : t("disabled")].filter(Boolean).join(" · "),
          tooltip: [p.source, p.skills.length ? `${t("Skills")}: ${p.skills.join(", ")}` : ""].filter(Boolean).join("\n") })),
        ...c.config.map((f) => file(f, "json")),
        ...(!mcp.length && !plugins.length && !c.config.length ? [{ kind: "info", id: "tools:none", label: t("No MCP servers, plugins or config files"), icon: "info" } as Node] : []),
      ],
    });

    if (project) {
      roots.push({
        kind: "group", id: "grp:project", label: t("agy project"), icon: "project", description: project.name,
        tooltip: t("agy remembers this folder as a project, with its own permissions."),
        children: () => [
          ...project.folders.map((f): Node => ({ kind: "info", id: `pf:${f}`, label: path.basename(f) || f, description: f, icon: "folder" })),
          ...(project.grants.length
            ? project.grants.map((g): Node => ({ kind: "info", id: `grant:${g.key}`, label: g.key, description: g.value, tooltip: g.value, icon: "shield" }))
            : [{ kind: "info", id: "grant:none", label: t("No saved permissions"), icon: "shield" } as Node]),
          file({ label: path.basename(project.file), path: project.file, scope: "global", detail: "~/.gemini/config/projects" }, "json"),
        ],
      });
    }

    roots.push({
      kind: "group", id: "grp:sessions", label: t("Sessions"), icon: "history", description: count(sessions.length), expanded: true,
      children: () => sessions.length
        ? sessions.map((s): Node => ({ kind: "session", id: `session:${s.sessionId}`, sessionId: s.sessionId, title: s.title, updatedAt: s.updatedAt, busy: s.busy, open: s.open }))
        : [{ kind: "info", id: "sessions:none", label: t("No sessions in this folder yet"), icon: "info" }],
    });
    return roots;
  }

  private sessionChildren(s: Extract<Node, { kind: "session" }>): Node[] {
    const root = this.deps.brainRoot();
    const b = readBrainContents(root, s.sessionId);
    if (!b.exists) return [{ kind: "info", id: `${s.id}:nobrain`, label: t("agy has not saved files for this session yet"), icon: "info" }];
    const file = (f: ProjectFile, icon?: string): Node => ({ kind: "file", id: `file:${f.path}`, file: f, icon });
    const out: Node[] = [
      { kind: "transcript", id: `${s.id}:main`, sessionId: s.sessionId, agentId: s.sessionId, title: s.title, label: t("Conversation"), description: t("readable log"), icon: "comment-discussion" },
    ];
    // Subagenten rekursiv (agy speichert sie als eigene Gespräche im Gehirn-Ordner)
    let nodes: ReturnType<BrainReader["readTree"]> = [];
    if (b.subagents.length) {
      try { nodes = new BrainReader(root, 1).readTree(s.sessionId, { rootTitle: s.title, now: 0 }); } catch { /* unlesbar */ }
    }
    const subs = nodes.filter((n) => n.parentId !== null);
    if (subs.length) {
      const depth = (id: string | null, d = 0): number => { const n = nodes.find((x) => x.id === id); return n?.parentId ? depth(n.parentId, d + 1) : d; };
      out.push({
        kind: "group", id: `${s.id}:subs`, label: t("Subagents"), icon: "organization", description: String(subs.length),
        children: () => subs.map((n): Node => ({
          kind: "transcript", id: `${s.id}:sub:${n.id}`, sessionId: s.sessionId, agentId: n.id, title: s.title,
          label: `${"  ".repeat(Math.max(0, depth(n.id) - 1))}${n.role}`,
          description: [n.typeName, n.model, `${n.stepCount} ${t("steps")}`].filter(Boolean).join(" · "), icon: "hubot",
        })),
      });
    }
    if (b.messages) out.push({ kind: "info", id: `${s.id}:msgs`, label: t("Messages between agents"), description: String(b.messages), icon: "mail",
      tooltip: t("Shown in each agent's log and in the swarm replay."), command: { command: "levity.project.replay", title: "", arguments: [s] } });
    if (b.steps.length) out.push({ kind: "group", id: `${s.id}:steps`, label: t("Step outputs"), icon: "output", description: String(b.steps.length),
      tooltip: t("Terminal output and file contents agy saw, one file per step."), children: () => b.steps.map((f) => file(f, "output")) });
    if (b.scratch.length) out.push({ kind: "group", id: `${s.id}:scratch`, label: t("Scratch files"), icon: "notebook", description: String(b.scratch.length), children: () => b.scratch.map((f) => file(f)) });
    if (b.uploads.length) out.push({ kind: "group", id: `${s.id}:uploads`, label: t("Uploads"), icon: "file-media", description: String(b.uploads.length), children: () => b.uploads.map((f) => file(f)) });
    out.push({ kind: "info", id: `${s.id}:folder`, label: t("Open brain folder"), icon: "folder-opened", tooltip: b.dir,
      command: { command: "revealFileInOS", title: "", arguments: [vscode.Uri.file(b.dir)] } });
    return out;
  }

  getTreeItem(n: Node): vscode.TreeItem {
    const it = this.treeItem(n);
    // Sonst liest der Bildschirmleser den Tooltip statt des Namens vor
    const label = typeof it.label === "string" ? it.label : it.label?.label ?? "";
    it.accessibilityInformation = { label: [label.trim(), typeof it.description === "string" ? it.description : ""].filter(Boolean).join(", ") };
    return it;
  }

  private treeItem(n: Node): vscode.TreeItem {
    const None = vscode.TreeItemCollapsibleState.None;
    switch (n.kind) {
      case "group": {
        const it = new vscode.TreeItem(n.label, n.expanded ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
        it.id = n.id; it.description = n.description; it.tooltip = n.tooltip; it.iconPath = new vscode.ThemeIcon(n.icon);
        return it;
      }
      case "file": {
        const it = new vscode.TreeItem(n.file.label, None);
        it.id = n.id; it.resourceUri = vscode.Uri.file(n.file.path);
        it.description = [n.file.scope === "global" ? t("global") : "", n.file.detail].filter(Boolean).join(" · ") || undefined;
        it.tooltip = n.file.path;
        if (n.icon) it.iconPath = new vscode.ThemeIcon(n.icon);
        it.command = { command: "vscode.open", title: t("Open"), arguments: [vscode.Uri.file(n.file.path), { preview: true }] };
        it.contextValue = "file";
        return it;
      }
      case "info": {
        const it = new vscode.TreeItem(n.label, None);
        it.id = n.id; it.description = n.description; it.tooltip = n.tooltip;
        if (n.icon) it.iconPath = new vscode.ThemeIcon(n.icon);
        it.command = n.command; it.contextValue = n.contextValue;
        return it;
      }
      case "team": {
        const it = new vscode.TreeItem(n.label, None);
        it.id = n.id; it.description = n.members.join(" · "); it.iconPath = new vscode.ThemeIcon("organization");
        it.tooltip = t("Team preset: {0}", n.members.join(", "));
        it.contextValue = "team";
        it.command = { command: "levity.project.edit", title: t("Edit"), arguments: [n] };
        return it;
      }
      case "agent": {
        const it = new vscode.TreeItem(n.label, None);
        it.id = n.id; it.description = n.description; it.tooltip = n.tooltip; it.iconPath = new vscode.ThemeIcon("hubot");
        it.contextValue = "agent";
        it.command = { command: "levity.project.edit", title: t("Edit"), arguments: [n] };
        return it;
      }
      case "session": {
        const it = new vscode.TreeItem(n.title, vscode.TreeItemCollapsibleState.Collapsed);
        it.id = n.id;
        it.description = [n.busy ? t("working") : n.open ? t("open") : "", ago(n.updatedAt)].filter(Boolean).join(" · ");
        it.iconPath = new vscode.ThemeIcon(n.busy ? "loading~spin" : "comment-discussion");
        it.tooltip = `${n.title}\n${n.sessionId}`;
        it.contextValue = "session";
        return it;
      }
      case "transcript": {
        const it = new vscode.TreeItem(n.label, None);
        it.id = n.id; it.description = n.description; it.iconPath = new vscode.ThemeIcon(n.icon);
        it.command = { command: "levity.project.openTranscript", title: t("Open"), arguments: [n] };
        it.contextValue = "transcript";
        return it;
      }
    }
  }

  // ---------- Lesbares Protokoll als virtuelles Markdown-Dokument ----------

  /** levity-brain:/<sitzung>/<agent>/<Name>.md – der Name erscheint im Titel der Vorschau. */
  transcriptUri(sessionId: string, agentId: string, title: string, name = title): vscode.Uri {
    const file = `${name.replace(/[\\/:*?"<>|#%]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "log"}.md`;
    return vscode.Uri.from({ scheme: TRANSCRIPT_SCHEME, path: `/${sessionId}/${agentId}/${file}`, query: new URLSearchParams({ title }).toString() });
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    const [, sessionId, agentId] = uri.path.split("/");
    const title = new URLSearchParams(uri.query).get("title") ?? t("Main agent");
    const root = this.deps.brainRoot();
    if (!sessionId || !fs.existsSync(path.join(root, sessionId))) return `# ${title}\n\n${t("agy has not saved files for this session yet")}\n`;
    const nodes = new BrainReader(root, 5000).readTree(sessionId, { rootTitle: title, now: 0 });
    return agentMarkdown(agentId, nodes);
  }
}
