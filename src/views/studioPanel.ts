// Agent Studio: eigene Subagents als Formular bearbeiten und Team-Vorlagen anlegen und starten.
import * as vscode from "vscode";
import fs from "node:fs";
import path from "node:path";
import type { HostToStudio, StudioAgent, StudioFocus, StudioToHost, TeamLiveInfo, TeamPreset, ThemeMessage } from "../shared/protocol";
import { agentDir, agentFileContent, listAgentResources, listStudioAgents, validateAgent } from "../agents/studio";
import { webviewHtml } from "./webviewHtml";
import { tr, uiLanguage } from "../l10n";

export const TEAMS_KEY = "levity.teams";
const BUILTINS = ["self", "research", "browser"];

export const DEFAULT_TEAMS: TeamPreset[] = [
  {
    id: "review", name: "Review squad", members: [
      { agent: "research", model: "flash_lite", brief: "Collect the context: relevant files, conventions and docs for the change." },
      { agent: "self", model: "pro", brief: "Review the change for bugs, risks and missing edge cases." },
      { agent: "self", model: "flash", brief: "Check the tests: what is covered, what is missing, and run them." },
    ],
  },
  {
    id: "research", name: "Research team", members: [
      { agent: "research", model: "flash", brief: "Research the question on the web and in the docs; cite sources." },
      { agent: "research", model: "flash_lite", brief: "Search this codebase for everything related to the question." },
    ],
  },
];

export interface StudioDeps {
  workspace: () => string | undefined;
  context: vscode.ExtensionContext;
  /** Agenten oder Teams geändert (Seitenleiste und Projektansicht neu zeichnen). */
  onChange: () => void;
  theme: () => ThemeMessage;
  tryAgent: (name: string) => Promise<void>;
  runTeam: (team: TeamPreset, task: string) => Promise<void>;
  /** Live-Stand gestarteter Teams (Team-Leinwand). */
  lives: () => TeamLiveInfo[];
  openChat: (sessionId: string, title: string) => Promise<void>;
  openAgentMap: (sessionId: string) => void;
  dismissLive: (teamId: string) => void;
}

export class StudioPanel {
  private static current?: StudioPanel;
  readonly panel: vscode.WebviewPanel;
  private ready = false;
  private pendingFocus?: StudioFocus;

  /** Live-Stand an ein offenes Studio schicken. */
  static live(lives: TeamLiveInfo[]): void {
    const cur = StudioPanel.current;
    if (cur?.ready) cur.post({ type: "teamLive", lives });
  }

  static show(extensionUri: vscode.Uri, deps: StudioDeps, focus?: StudioFocus): void {
    const cur = StudioPanel.current;
    if (cur) {
      cur.panel.reveal(); cur.pushState();
      if (focus) { if (cur.ready) cur.post({ type: "focus", focus }); else cur.pendingFocus = focus; }
      return;
    }
    StudioPanel.current = new StudioPanel(extensionUri, deps);
    StudioPanel.current.pendingFocus = focus;
  }

  private constructor(extensionUri: vscode.Uri, private readonly deps: StudioDeps) {
    this.panel = vscode.window.createWebviewPanel("levity.studio", tr("Agent Studio"), vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist", "webview")],
    });
    this.panel.iconPath = vscode.Uri.joinPath(extensionUri, "media", "icon.png");
    this.panel.webview.html = webviewHtml(this.panel.webview, extensionUri, "studio", "Levity – Agent Studio");
    this.panel.webview.onDidReceiveMessage((m: StudioToHost) => this.onMessage(m));
    this.panel.onDidChangeViewState(() => { if (this.panel.visible) this.pushState(); });
    this.panel.onDidDispose(() => { StudioPanel.current = undefined; });
  }

  private post(m: HostToStudio): void { void this.panel.webview.postMessage(m); }

  private teams(): TeamPreset[] {
    return this.deps.context.globalState.get<TeamPreset[]>(TEAMS_KEY) ?? DEFAULT_TEAMS;
  }

  private pushState(): void {
    const ws = this.deps.workspace();
    this.post({ type: "state", agents: listStudioAgents(ws), teams: this.teams(), builtins: BUILTINS, resources: listAgentResources(ws) });
  }

  private async onMessage(m: StudioToHost): Promise<void> {
    try {
      switch (m.type) {
        case "ready":
          this.post(this.deps.theme());
          this.post({ type: "init", locale: uiLanguage(), hasWorkspace: !!this.deps.workspace() });
          this.pushState();
          this.ready = true;
          this.post({ type: "teamLive", lives: this.deps.lives() });
          if (this.pendingFocus) { this.post({ type: "focus", focus: this.pendingFocus }); this.pendingFocus = undefined; }
          break;
        case "saveAgent": this.saveAgent(m.agent, m.previousPath); break;
        case "deleteAgent": await this.deleteAgent(m.path, m.name); break;
        case "openFile": await vscode.window.showTextDocument(vscode.Uri.file(m.path), { preview: false, viewColumn: vscode.ViewColumn.Beside }); break;
        case "tryAgent": await this.deps.tryAgent(m.name); break;
        case "saveTeams":
          await this.deps.context.globalState.update(TEAMS_KEY, m.teams);
          this.deps.onChange();
          this.pushState();
          break;
        case "runTeam": {
          const team = this.teams().find((t) => t.id === m.teamId);
          if (team && m.task.trim()) await this.deps.runTeam(team, m.task);
          break;
        }
        case "openChat": await this.deps.openChat(m.sessionId, m.title); break;
        case "openAgentMap": this.deps.openAgentMap(m.sessionId); break;
        case "dismissLive": this.deps.dismissLive(m.teamId); break;
      }
    } catch (e) {
      this.post({ type: "error", message: String((e as Error)?.message ?? e) });
    }
  }

  private saveAgent(agent: StudioAgent, previousPath?: string): void {
    const problem = validateAgent(agent);
    if (problem) { this.post({ type: "error", message: tr(problem) }); return; }
    const dir = agentDir(agent.scope, this.deps.workspace());
    if (!dir) { this.post({ type: "error", message: tr("Open a folder to save agents in the workspace.") }); return; }
    // Bestehende Datei behalten, solange Name und Ort gleich bleiben (auch die Ordnerform <name>/agent.md)
    const same = previousPath && path.dirname(previousPath).startsWith(dir) &&
      (path.basename(previousPath, ".md") === agent.name || (path.basename(previousPath) === "agent.md" && path.basename(path.dirname(previousPath)) === agent.name));
    const target = same ? previousPath! : path.join(dir, `${agent.name}.md`);
    if (!same && fs.existsSync(target)) { this.post({ type: "error", message: tr("An agent named \"{0}\" already exists there.", agent.name) }); return; }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, agentFileContent(agent, target, previousPath, this.deps.workspace()), "utf8");
    if (previousPath && !same && fs.existsSync(previousPath)) fs.unlinkSync(previousPath); // umbenannt oder verschoben
    this.post({ type: "saved", path: target });
    this.deps.onChange();
    this.pushState();
  }

  private async deleteAgent(file: string, name: string): Promise<void> {
    const ok = tr("Delete");
    if (await vscode.window.showWarningMessage(tr("Delete the agent \"{0}\"?", name), { modal: true, detail: file }, ok) !== ok) return;
    fs.unlinkSync(file);
    const dir = path.dirname(file);
    if (path.basename(file) === "agent.md" && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
    this.deps.onChange();
    this.pushState();
  }
}
