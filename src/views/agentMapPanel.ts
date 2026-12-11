// "Agenten-Karte": eigener Tab mit dem Baum aus Haupt- und Unteragenten einer Sitzung.
import * as vscode from "vscode";
import type { AgentMapToHost, AgentNode, HostToAgentMap, SubagentModel } from "../shared/protocol";
import { isSubagentModel } from "../shared/restart";
import { webviewHtml } from "./webviewHtml";
import { tr, uiLanguage } from "../l10n";

export class AgentMapPanel {
  readonly panel: vscode.WebviewPanel;
  private ready = false;
  private pending?: HostToAgentMap;
  private extra: HostToAgentMap[] = [];

  constructor(
    extensionUri: vscode.Uri, private title: string, private readonly onDispose: () => void,
    private readonly openLink: (href: string) => void,
    private readonly onRestart: (agentId: string, model: SubagentModel) => void,
  ) {
    this.panel = vscode.window.createWebviewPanel("levity.agents", this.tabTitle(), { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false }, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist", "webview")],
    });
    this.panel.iconPath = vscode.Uri.joinPath(extensionUri, "media", "icon.png");
    this.panel.webview.html = webviewHtml(this.panel.webview, extensionUri, "agents", "Levity – Agents");
    this.panel.webview.onDidReceiveMessage((m: AgentMapToHost) => this.onMessage(m));
    this.panel.onDidDispose(() => this.onDispose());
  }

  private tabTitle(): string {
    return `${tr("Agents")} · ${this.title}`;
  }

  update(nodes: AgentNode[], title: string): void {
    this.title = title;
    this.panel.title = this.tabTitle();
    const msg: HostToAgentMap = { type: "agents", nodes, title };
    if (!this.ready) { this.pending = msg; return; }
    void this.panel.webview.postMessage(msg);
  }

  reveal(): void { this.panel.reveal(); }

  post(msg: HostToAgentMap): void {
    if (!this.ready) { this.extra.push(msg); return; }
    void this.panel.webview.postMessage(msg);
  }

  private async onMessage(m: AgentMapToHost): Promise<void> {
    switch (m.type) {
      case "ready":
        this.ready = true;
        void this.panel.webview.postMessage({ type: "init", title: this.title, locale: uiLanguage(), workspace: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath } satisfies HostToAgentMap);
        if (this.pending) { void this.panel.webview.postMessage(this.pending); this.pending = undefined; }
        for (const x of this.extra.splice(0)) void this.panel.webview.postMessage(x);
        break;
      case "openLink":
        this.openLink(m.href);
        break;
      case "copy":
        await vscode.env.clipboard.writeText(m.text);
        break;
      case "openDefinition":
        await vscode.window.showTextDocument(vscode.Uri.file(m.path), { preview: true, viewColumn: vscode.ViewColumn.Active });
        break;
      case "restartSubagent":
        if (isSubagentModel(m.model)) this.onRestart(m.agentId, m.model);
        break;
    }
  }
}
