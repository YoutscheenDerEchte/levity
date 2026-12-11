// Seitenleiste (Activity-Bar): Konto & Verbrauch, neue Sitzung, Sitzungsliste.
import * as vscode from "vscode";
import type { HostToSidebar, SidebarToHost } from "../shared/protocol";
import type { SessionManager } from "../sessions/manager";
import { webviewHtml } from "./webviewHtml";
import { normalizeAgyPath } from "../util/paths";
import { tr } from "../l10n";

export const SPONSOR_URL = "https://ko-fi.com/levity_youtscheen";
export const INSTALL_HELP_URL = "https://antigravity.google/docs/cli/install";

export class SidebarProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private initialLoad = false;

  constructor(private readonly extensionUri: vscode.Uri, private readonly manager: SessionManager) {
    manager.onDidChange(() => this.push());
    manager.themeListeners.add(() => this.pushTheme());
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "dist", "webview")],
    };
    view.webview.html = webviewHtml(view.webview, this.extensionUri, "sidebar", "Levity");
    view.webview.onDidReceiveMessage((m: SidebarToHost) => this.onMessage(m));
    view.onDidChangeVisibility(() => { if (view.visible) this.push(); });
  }

  private push(): void {
    if (!this.view) return;
    const msg: HostToSidebar = { type: "state", state: this.manager.sidebarState() };
    void this.view.webview.postMessage(msg);
  }

  private pushTheme(): void {
    if (!this.view) return;
    const msg: HostToSidebar = { type: "theme", ...this.manager.accent() };
    void this.view.webview.postMessage(msg);
  }

  private async onMessage(m: SidebarToHost): Promise<void> {
    switch (m.type) {
      case "ready":
        this.pushTheme();
        if (!this.initialLoad && vscode.workspace.getConfiguration("levity").get<boolean>("startAnimation", true)) void this.view?.webview.postMessage({ type: "splash" } satisfies HostToSidebar);
        this.push();
        if (!this.initialLoad) { this.initialLoad = true; void this.manager.refreshAll(); }
        break;
      case "newSession": await this.manager.newSession(); break;
      case "openSession": await this.manager.openSession(m.sessionId, m.title); break;
      case "renameSession": await this.manager.renameSession(m.sessionId, m.title); break;
      case "deleteSession": await this.manager.deleteSession(m.sessionId, m.title); break;
      case "refresh": await this.manager.refreshAll(); break;
      case "login": await this.manager.login(m.methodId); break;
      case "cancelLogin": this.manager.cancelLogin(); break;
      case "loginTerminal": await this.manager.loginInTerminal(); break;
      case "logout": await this.manager.logout(m.switchAccount); break;
      case "openUrl": if (/^https:\/\//.test(m.url)) await vscode.env.openExternal(vscode.Uri.parse(m.url)); break;
      case "cancelSetupJob": this.manager.cancelSetupJob(); break;
      case "installTerminal": await this.manager.installInTerminal(); break;
      case "searchSessions": {
        const hits = this.manager.searchSessions(m.query);
        void this.view?.webview.postMessage({ type: "searchResults", query: m.query, hits } satisfies HostToSidebar);
        break;
      }
      case "remoteControl": await this.manager.remoteControl(m.action); break;
      case "openStudio": this.manager.openStudio(m.focus); break;
      case "runTeam": await this.manager.runTeamById(m.teamId, m.task); break;
      case "openProject": {
        const folder = m.cwd ?? this.manager.workspaceFolder;
        if (folder) this.manager.openProjectPage(normalizeAgyPath(folder), m.sessionId);
        else void vscode.window.showInformationMessage(tr("This session has no project folder."));
        break;
      }
      case "toolAdd": {
        const items = [
          { label: `$(add) ${tr("Add your own MCP server, plugin or skill")}`, run: async () => this.manager.openCatalog("custom") },
          { label: `$(watch) ${tr("New schedule (agy guides you)")}`, run: () => this.manager.scheduleNew() },
          { label: `$(star-empty) ${tr("Discover plugins & MCP servers")}`, run: async () => this.manager.openCatalog() },
        ];
        const pick = await vscode.window.showQuickPick(items, { title: "Levity – MCP & plugins" });
        if (pick) await pick.run();
        break;
      }
      case "replaySession": await this.manager.replaySession(m.sessionId, m.title); break;
      case "openSettings": await vscode.commands.executeCommand("workbench.action.openSettings", "levity"); break;
      case "installHelp": await vscode.env.openExternal(vscode.Uri.parse(INSTALL_HELP_URL)); break;
      case "runInstall": await this.manager.runInstall(); break;
      case "runUpdate": await this.manager.runUpdate(); break;
      case "copy":
        await vscode.env.clipboard.writeText(m.text);
        void vscode.window.setStatusBarMessage(tr("Copied to clipboard"), 2500);
        break;
      case "sponsor": await vscode.env.openExternal(vscode.Uri.parse(SPONSOR_URL)); break;
      case "mcpToggle": await this.manager.mcpToggle(m.name, m.enable); break;
      case "mcpAdd": await this.manager.mcpAdd(); break;
      case "skillOpen": await this.manager.skillOpen(m.path); break;
      case "skillRemove": await this.manager.skillRemove(m.path, m.name); break;
      case "openCatalog": this.manager.openCatalog(m.tab); break;
      case "mcpRemove": await this.manager.mcpRemove(m.name); break;
      case "pluginToggle": await this.manager.pluginToggle(m.name, m.enable); break;
      case "pluginInstall": await this.manager.pluginInstall(); break;
      case "pluginRemove": await this.manager.pluginRemove(m.name); break;
      case "scheduleNew": await this.manager.scheduleNew(); break;
      case "scheduleOpen": await vscode.window.showTextDocument(vscode.Uri.file(m.path), { preview: true }); break;
      case "scheduleRemove": await this.manager.scheduleRemove(m.id, m.name); break;
      case "whatsNew": await this.manager.showWhatsNew(); break;
      case "reportIssue": await this.manager.reportIssue(); break;
    }
  }
}
