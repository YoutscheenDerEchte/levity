// Katalog-Tab: empfohlene und verfügbare Plugins sowie MCP-Server zum Installieren.
import * as vscode from "vscode";
import type { CatalogTab, CatalogToHost, HostToCatalog } from "../shared/protocol";
import { webviewHtml } from "./webviewHtml";
import { tr, uiLanguage } from "../l10n";

export interface CatalogHost {
  loadCatalog(force: boolean): Promise<void>;
  installPlugin(name: string, marketplace: string): Promise<void>;
  addCatalogMcp(name: string): Promise<void>;
  addCustomMcp(name: string, target: string, headers: string[], env: string[]): Promise<void>;
  installCustomPlugin(source: string): Promise<void>;
  addSkill(source: string, scope: "workspace" | "global"): Promise<void>;
  pickFolder(purpose: "plugin" | "skill"): Promise<void>;
  catalogSnapshot(): HostToCatalog[];
}

export class CatalogPanel {
  readonly panel: vscode.WebviewPanel;
  private ready = false;
  private tab?: CatalogTab;

  constructor(extensionUri: vscode.Uri, private readonly host: CatalogHost, tab: CatalogTab | undefined, onDispose: () => void) {
    this.tab = tab;
    this.panel = vscode.window.createWebviewPanel("levity.catalog", tr("Levity: Plugins & MCP"), vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist", "webview")],
    });
    this.panel.iconPath = vscode.Uri.joinPath(extensionUri, "media", "icon.png");
    this.panel.webview.html = webviewHtml(this.panel.webview, extensionUri, "catalog", "Levity – Catalog");
    this.panel.webview.onDidReceiveMessage((m: CatalogToHost) => void this.onMessage(m));
    this.panel.onDidDispose(onDispose);
  }

  reveal(tab?: CatalogTab): void {
    this.panel.reveal();
    if (tab && this.ready) this.post({ type: "init", locale: uiLanguage(), tab });
  }

  post(msg: HostToCatalog): void {
    if (this.ready) void this.panel.webview.postMessage(msg);
  }

  private async onMessage(m: CatalogToHost): Promise<void> {
    switch (m.type) {
      case "ready":
        this.ready = true;
        this.post({ type: "init", locale: uiLanguage(), tab: this.tab });
        for (const x of this.host.catalogSnapshot()) this.post(x);
        await this.host.loadCatalog(false);
        break;
      case "reload": await this.host.loadCatalog(true); break;
      case "installPlugin": await this.host.installPlugin(m.name, m.marketplace); break;
      case "addMcp": await this.host.addCatalogMcp(m.name); break;
      case "addCustomMcp": await this.host.addCustomMcp(m.name, m.target, m.headers, m.env); break;
      case "installCustomPlugin": await this.host.installCustomPlugin(m.source); break;
      case "addSkill": await this.host.addSkill(m.source, m.scope); break;
      case "pickFolder": await this.host.pickFolder(m.purpose); break;
      case "openSidebar": await vscode.commands.executeCommand("levity.sidebar.focus"); break;
      case "openLink":
        if (/^https:\/\//i.test(m.href)) await vscode.env.openExternal(vscode.Uri.parse(m.href));
        break;
    }
  }
}
