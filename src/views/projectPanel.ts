// Projektseite (eigener Tab): alles, was agy zu einem Projektordner liest oder anlegt – Regeln, Agenten & Teams,
// Skills, MCP/Plugins/Zeitpläne, das agy-Projekt und alle Sitzungen des Ordners samt Gehirn (Protokolle, Ausgaben).
// Geöffnet über den Projekt-Knopf einer Sitzung in der Seitenleiste.
import * as vscode from "vscode";
import fs from "node:fs";
import path from "node:path";
import type { BrainInfo, HostToProject, ProjectData, ProjectToHost, SessionListItem, StudioFocus, StudioSummary, ThemeMessage, ToolsState } from "../shared/protocol";
import { BrainReader } from "../agents/brain";
import { findAgyProject, findCustomizations, readBrainContents } from "../agents/project";
import { listStudioAgents } from "../agents/studio";
import { pathKey } from "../util/paths";
import { webviewHtml } from "./webviewHtml";
import type { TranscriptDocs } from "./transcriptDocs";
import { tr, uiLanguage } from "../l10n";

export interface ProjectDeps {
  workspace: () => string | undefined;
  brainRoot: () => string;
  sessions: () => SessionListItem[];
  teams: () => StudioSummary["teams"];
  tools: () => ToolsState | undefined;
  theme: () => ThemeMessage;
  docs: TranscriptDocs;
  openSession: (id: string, title: string) => Promise<void>;
  replay: (id: string, title: string) => Promise<void>;
  openStudio: (focus?: StudioFocus) => void;
  runTeam: (teamId: string, task?: string) => Promise<void>;
  openCatalog: () => void;
}

export const RULES_TEMPLATE = `# AGENTS.md

Guidelines for AI agents working in this project. agy reads this file automatically.

## Project
- What it does:
- Main folders:

## Commands
- Build:
- Test:

## Conventions
-

## Don'ts
-
`;

export class ProjectPanel {
  private static open = new Map<string, ProjectPanel>();
  readonly panel: vscode.WebviewPanel;
  private ready = false;
  private lastKey = "";

  /** Seite für den Ordner öffnen (oder nach vorne holen) und die Sitzung `focus` aufklappen. */
  static show(extensionUri: vscode.Uri, folder: string, deps: ProjectDeps, focus?: string): void {
    const key = pathKey(folder);
    const existing = ProjectPanel.open.get(key);
    if (existing) { existing.focus = focus; existing.panel.reveal(); existing.push(true); return; }
    ProjectPanel.open.set(key, new ProjectPanel(extensionUri, folder, deps, focus));
  }

  /** Alle offenen Seiten aktualisieren (nur wenn sich etwas geändert hat). */
  static refreshAll(force = false): void { for (const p of ProjectPanel.open.values()) p.push(force); }

  private constructor(extensionUri: vscode.Uri, private readonly folder: string, private readonly deps: ProjectDeps, private focus?: string) {
    this.panel = vscode.window.createWebviewPanel("levity.project", `${tr("Project")} · ${path.basename(folder) || folder}`, vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist", "webview")],
    });
    this.panel.iconPath = vscode.Uri.joinPath(extensionUri, "media", "icon.png");
    this.panel.webview.html = webviewHtml(this.panel.webview, extensionUri, "project", "Levity – Project");
    this.panel.webview.onDidReceiveMessage((m: ProjectToHost) => void this.onMessage(m));
    this.panel.onDidDispose(() => ProjectPanel.open.delete(pathKey(this.folder)));
  }

  private post(m: HostToProject): void { void this.panel.webview.postMessage(m); }

  private sessions(): ProjectData["sessions"] {
    const want = pathKey(this.folder);
    return this.deps.sessions()
      .filter((s) => pathKey(s.cwd) === want || (s.open && !s.cwd && pathKey(this.deps.workspace()) === want))
      .map((s) => ({ sessionId: s.sessionId, title: s.title, updatedAt: s.updatedAt, busy: s.busy, open: s.open }));
  }

  private data(): ProjectData {
    const c = findCustomizations(this.folder);
    const p = findAgyProject(this.folder);
    return {
      folder: this.folder, name: path.basename(this.folder) || this.folder,
      isWorkspace: pathKey(this.deps.workspace()) === pathKey(this.folder),
      ...c,
      agents: listStudioAgents(this.folder).map((a) => ({ name: a.name, scope: a.scope, model: a.model, description: a.description, path: a.path ?? "" })),
      teams: this.deps.teams(),
      tools: this.deps.tools(),
      agyProject: p && { name: p.name, file: p.file, grants: p.grants },
      sessions: this.sessions(),
      focus: this.focus,
    };
  }

  push(force = false): void {
    if (!this.ready) return;
    const data = this.data();
    const key = JSON.stringify({ ...data, focus: undefined });
    if (!force && key === this.lastKey) return;
    this.lastKey = key;
    this.post({ type: "project", data });
  }

  private brain(sessionId: string): BrainInfo {
    const root = this.deps.brainRoot();
    const b = readBrainContents(root, sessionId);
    let agents: BrainInfo["agents"] = [];
    if (b.exists) {
      try {
        const title = this.deps.sessions().find((s) => s.sessionId === sessionId)?.title ?? tr("Main agent");
        agents = new BrainReader(root, 1).readTree(sessionId, { rootTitle: title, now: 0 }).map((n) => ({
          id: n.id, parentId: n.parentId, role: n.role, typeName: n.typeName, model: n.model, steps: n.stepCount, tokens: n.tokens.input + n.tokens.output,
        }));
      } catch { /* unlesbar */ }
    }
    return { dir: b.dir, exists: b.exists, agents, messages: b.messages, steps: b.steps, scratch: b.scratch, uploads: b.uploads };
  }

  private async onMessage(m: ProjectToHost): Promise<void> {
    switch (m.type) {
      case "ready":
        this.ready = true;
        this.post(this.deps.theme());
        this.post({ type: "init", locale: uiLanguage() });
        this.push(true);
        break;
      case "refresh": this.push(true); break;
      case "openFile": await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(m.path), { preview: true, viewColumn: vscode.ViewColumn.Beside }); break;
      case "openLog": await this.deps.docs.open(m.sessionId, m.agentId, m.title, m.name); break;
      case "loadBrain": this.post({ type: "brain", sessionId: m.sessionId, brain: this.brain(m.sessionId) }); break;
      case "openSession": await this.deps.openSession(m.sessionId, m.title); break;
      case "replay": await this.deps.replay(m.sessionId, m.title); break;
      case "revealBrain": await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(path.join(this.deps.brainRoot(), m.sessionId))); break;
      case "openStudio": this.deps.openStudio(m.focus); break;
      case "runTeam": await this.deps.runTeam(m.teamId, m.task); break;
      case "openCatalog": this.deps.openCatalog(); break;
      case "openFolder": await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(this.folder), { forceNewWindow: true }); break;
      case "createRules": {
        const file = path.join(this.folder, "AGENTS.md");
        if (!fs.existsSync(file)) fs.writeFileSync(file, RULES_TEMPLATE, "utf8");
        await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false, viewColumn: vscode.ViewColumn.Beside });
        this.push(true);
        break;
      }
    }
  }
}
