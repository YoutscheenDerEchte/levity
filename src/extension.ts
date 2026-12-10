import * as vscode from "vscode";
import { SessionManager } from "./sessions/manager";
import { SidebarProvider } from "./views/sidebar";
import { APPLIED_SCHEME, DIFF_SCHEME, PROPOSED_SCHEME } from "./editor/diff";
import { FixWithAgyProvider } from "./editor/agentMarks";
import { createStatusBar } from "./views/statusBar";
import type { ChatPanel } from "./views/chatPanel";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Levity", { log: true });
  const manager = new SessionManager(context, output);
  const sidebar = new SidebarProvider(context.extensionUri, manager);

  context.subscriptions.push(
    output,
    manager,
    createStatusBar(manager),
    vscode.window.registerWebviewViewProvider("levity.sidebar", sidebar, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.workspace.registerTextDocumentContentProvider(DIFF_SCHEME, manager.diff),
    vscode.workspace.registerTextDocumentContentProvider(PROPOSED_SCHEME, manager.diff),
    vscode.workspace.registerTextDocumentContentProvider(APPLIED_SCHEME, manager.diff),
    vscode.commands.registerCommand("levity.undoAppliedChange", (uri?: vscode.Uri) => manager.diff.undoApplied(uri)),
    vscode.commands.registerCommand("levity.acceptProposal", (uri?: vscode.Uri) => manager.diff.decide(uri, true)),
    vscode.commands.registerCommand("levity.rejectProposal", (uri?: vscode.Uri) => manager.diff.decide(uri, false)),
    vscode.commands.registerCommand("levity.newSession", () => manager.newSession()),
    vscode.commands.registerCommand("levity.refresh", () => manager.refreshAll()),
    vscode.commands.registerCommand("levity.login", () => manager.login()),
    vscode.commands.registerCommand("levity.logout", () => manager.logout(false)),
    vscode.commands.registerCommand("levity.openReplay", () => withPanel(manager, (p) => manager.openReplay(p))),
    vscode.commands.registerCommand("levity.openStudio", () => manager.openStudio()),
    vscode.commands.registerCommand("levity.fixWithAgy", (uri: vscode.Uri, line: number, message: string, source?: string) => manager.fixWithAgy(uri, line, message, source)),
    vscode.commands.registerCommand("levity.clearAgentMarks", () => manager.marks.clear()),
    vscode.commands.registerCommand("levity.remoteControl", async () => {
      const start = vscode.l10n.t("Start Remote Control");
      const stop = vscode.l10n.t("Stop Remote Control");
      const pick = await vscode.window.showQuickPick([start, stop], { title: "Levity – Remote Control" });
      if (pick) await manager.remoteControl(pick === start ? "start" : "stop");
    }),
    vscode.languages.registerCodeActionsProvider({ scheme: "file" }, new FixWithAgyProvider(), FixWithAgyProvider.metadata),
    vscode.commands.registerCommand("levity.switchAccount", () => manager.logout(true)),
    vscode.commands.registerCommand("levity.installAgy", () => manager.runInstall()),
    vscode.commands.registerCommand("levity.updateAgy", () => manager.runUpdate()),
    vscode.commands.registerCommand("levity.forkSession", () => {
      const panel = manager.focusedPanel();
      if (panel) return manager.forkSession(panel);
      void vscode.window.showInformationMessage(vscode.l10n.t("Open a Levity chat first."));
    }),
    vscode.commands.registerCommand("levity.exportChat", () => withPanel(manager, (p) => p.requestExport())),
    vscode.commands.registerCommand("levity.showCommandLog", () => withPanel(manager, (p) => p.showCommandLog())),
    vscode.commands.registerCommand("levity.whatsNew", () => manager.showWhatsNew()),
    vscode.commands.registerCommand("levity.reportIssue", () => manager.reportIssue()),
    vscode.commands.registerCommand("levity.openAgentMap", () => withPanel(manager, (p) => manager.openAgentMap(p))),
    vscode.commands.registerCommand("levity.manageMcp", () => manager.mcpPick()),
    vscode.commands.registerCommand("levity.openCatalog", () => manager.openCatalog()),
    vscode.commands.registerCommand("levity.addSelectionToChat", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.selection.isEmpty) return;
      const rel = vscode.workspace.asRelativePath(editor.document.uri);
      const s = editor.selection.start.line + 1;
      const e = editor.selection.end.line + 1;
      const lang = editor.document.languageId;
      const text = editor.document.getText(editor.selection);
      const panel = await manager.activePanel();
      panel.insertText(`@${rel}#L${s}${e !== s ? `-${e}` : ""}\n\`\`\`${lang}\n${text}\n\`\`\`\n`,
        [{ rel: `${rel}#L${s}${e !== s ? `-${e}` : ""}`, path: editor.document.uri.fsPath }]);
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("levity.agyPath")) void manager.refreshAll();
    }),
  );
  // Kontext-Schlüssel für den Walkthrough setzen, auch wenn die Seitenleiste noch zu ist
  void manager.resolveAgy().then(() => manager.syncContext());
  manager.checkWhatsNew();
}

function withPanel(manager: SessionManager, fn: (panel: ChatPanel) => unknown): void {
  const panel = manager.focusedPanel();
  if (panel) { void fn(panel); return; }
  void vscode.window.showInformationMessage(vscode.l10n.t("Open a Levity chat first."));
}

export function deactivate(): void { /* Ressourcen hängen an context.subscriptions */ }
