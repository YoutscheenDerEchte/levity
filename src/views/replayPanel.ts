// Schwarm-Replay: Zeitleiste einer Sitzung in einem eigenen Tab, mit Export als eigenständige HTML-Datei.
import * as vscode from "vscode";
import fs from "node:fs";
import os from "node:os";
import type { HostToReplay, ReplayData, ReplayToHost, ThemeMessage } from "../shared/protocol";
import { replayHtml } from "../agents/replay";
import { webviewHtml } from "./webviewHtml";

/** Dunkles Standard-Farbschema für exportierte Replays (außerhalb von VS Code gibt es keine Theme-Variablen). */
const EXPORT_THEME = [
  "--vscode-font-family:'Segoe UI',system-ui,-apple-system,sans-serif", "--vscode-font-size:13px",
  "--vscode-editor-font-family:Consolas,'SF Mono',monospace", "--vscode-foreground:#cccccc", "--vscode-descriptionForeground:#9d9d9d",
  "--vscode-editor-background:#1e1e1e", "--vscode-sideBar-background:#181818", "--vscode-panel-border:#2b2b2b",
  "--vscode-button-background:#0078d4", "--vscode-button-foreground:#ffffff", "--vscode-button-hoverBackground:#026ec1",
  "--vscode-button-secondaryBackground:#313131", "--vscode-button-secondaryForeground:#cccccc", "--vscode-textLink-foreground:#4daafc",
  "--vscode-list-hoverBackground:#2a2d2e", "--vscode-input-background:#313131", "--vscode-input-border:#3c3c3c",
  "--vscode-scrollbarSlider-background:#79797966", "--vscode-scrollbarSlider-hoverBackground:#646464b3",
].join(";");

export class ReplayPanel {
  private static open = new Map<string, ReplayPanel>();
  readonly panel: vscode.WebviewPanel;
  private ready = false;

  static show(extensionUri: vscode.Uri, data: ReplayData, theme: ThemeMessage): void {
    const existing = ReplayPanel.open.get(data.sessionId);
    if (existing) { existing.data = data; existing.push(theme); existing.panel.reveal(); return; }
    ReplayPanel.open.set(data.sessionId, new ReplayPanel(extensionUri, data, theme));
  }

  private constructor(private readonly extensionUri: vscode.Uri, private data: ReplayData, private readonly theme: ThemeMessage) {
    this.panel = vscode.window.createWebviewPanel("levity.replay", `${vscode.l10n.t("Replay")} · ${data.title}`, vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist", "webview")],
    });
    this.panel.iconPath = vscode.Uri.joinPath(extensionUri, "media", "icon.png");
    this.panel.webview.html = webviewHtml(this.panel.webview, extensionUri, "replay", "Levity – Replay");
    this.panel.webview.onDidReceiveMessage((m: ReplayToHost) => this.onMessage(m));
    this.panel.onDidDispose(() => ReplayPanel.open.delete(this.data.sessionId));
  }

  private push(theme: ThemeMessage): void {
    if (!this.ready) return;
    const msgs: HostToReplay[] = [theme, { type: "replay", data: this.data, canExport: true }];
    for (const m of msgs) void this.panel.webview.postMessage(m);
  }

  private async onMessage(m: ReplayToHost): Promise<void> {
    switch (m.type) {
      case "ready": this.ready = true; this.push(this.theme); break;
      case "export": await exportReplay(this.extensionUri, this.data); break;
      case "openLink": if (/^https:\/\//.test(m.href)) await vscode.env.openExternal(vscode.Uri.parse(m.href)); break;
    }
  }
}

export async function exportReplay(extensionUri: vscode.Uri, data: ReplayData): Promise<void> {
  const ok = vscode.l10n.t("Export");
  const detail = vscode.l10n.t("The file contains this session's prompts, agent answers and tool activity. Paths inside the workspace and your home folder are shortened. Check the content before you share it.");
  if (await vscode.window.showWarningMessage(vscode.l10n.t("Export the replay as an HTML file?"), { modal: true, detail }, ok) !== ok) return;
  const slug = data.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "session";
  const base = vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(os.homedir());
  const target = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.joinPath(base, `levity-replay-${slug}.html`),
    filters: { HTML: ["html"] },
  });
  if (!target) return;
  const dir = vscode.Uri.joinPath(extensionUri, "dist", "webview");
  const js = fs.readFileSync(vscode.Uri.joinPath(dir, "replay.js").fsPath, "utf8");
  const css = fs.readFileSync(vscode.Uri.joinPath(dir, "replay.css").fsPath, "utf8");
  await vscode.workspace.fs.writeFile(target, new TextEncoder().encode(replayHtml(data, js, css, EXPORT_THEME)));
  const open = vscode.l10n.t("Open in browser");
  if (await vscode.window.showInformationMessage(vscode.l10n.t("Replay saved: {0}", target.fsPath), open) === open) {
    await vscode.env.openExternal(target);
  }
}
