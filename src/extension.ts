import * as vscode from "vscode";
import { SessionManager } from "./sessions/manager";
import { SidebarProvider } from "./views/sidebar";
import { APPLIED_SCHEME, DIFF_SCHEME, PROPOSED_SCHEME } from "./editor/diff";
import { FixWithAgyProvider } from "./editor/agentMarks";
import { createStatusBar } from "./views/statusBar";
import type { ChatPanel } from "./views/chatPanel";
import { ProjectTree, TRANSCRIPT_SCHEME, type ProjectNode } from "./views/projectTree";
import type { StudioFocus } from "./shared/protocol";
import fs from "node:fs";
import path from "node:path";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Levity", { log: true });
  const manager = new SessionManager(context, output);
  const sidebar = new SidebarProvider(context.extensionUri, manager);
  const project = new ProjectTree({
    workspace: () => manager.workspaceFolder,
    brainRoot: () => manager.brainRoot,
    sessions: () => manager.sessionItems(),
    studio: () => manager.studioSummary(),
    tools: () => manager.toolsState,
  });
  const projectView = vscode.window.createTreeView("levity.project", { treeDataProvider: project, showCollapseAll: true });
  const projectTitle = () => { projectView.description = manager.workspaceFolder ? path.basename(manager.workspaceFolder) : undefined; };
  projectTitle();
  manager.onDidChange(() => project.sessionsMaybeChanged());
  manager.onDidChangeStudio(() => project.refresh());
  const rulesWatcher = vscode.workspace.createFileSystemWatcher("**/{GEMINI.md,AGENTS.md,.agents/**,.agent/**,_agents/**,_agent/**}");
  for (const ev of [rulesWatcher.onDidCreate, rulesWatcher.onDidDelete]) ev(() => project.refresh());

  context.subscriptions.push(
    output,
    manager,
    project, projectView, rulesWatcher,
    vscode.workspace.onDidChangeWorkspaceFolders(() => { projectTitle(); project.refresh(); }),
    vscode.workspace.registerTextDocumentContentProvider(TRANSCRIPT_SCHEME, project),
    vscode.commands.registerCommand("levity.project.refresh", () => { void manager.refreshAll(); project.refresh(true); }),
    vscode.commands.registerCommand("levity.project.openTranscript", async (n: Extract<ProjectNode, { kind: "transcript" }>) => {
      const uri = project.transcriptUri(n.sessionId, n.agentId, n.title, n.agentId === n.sessionId ? n.title : n.label.trim());
      await vscode.commands.executeCommand("markdown.showPreview", uri);
    }),
    vscode.commands.registerCommand("levity.project.edit", (n: ProjectNode) => {
      if (n?.kind === "team") manager.openStudio({ tab: "teams", teamId: n.teamId });
      else if (n?.kind === "agent") manager.openStudio({ tab: "agents", path: n.path });
    }),
    vscode.commands.registerCommand("levity.project.runTeam", (n: ProjectNode) => { if (n?.kind === "team") void manager.runTeamById(n.teamId); }),
    vscode.commands.registerCommand("levity.project.openChat", (n: ProjectNode) => { if (n?.kind === "session") void manager.openSession(n.sessionId, n.title); }),
    vscode.commands.registerCommand("levity.project.replay", (n: ProjectNode) => { if (n?.kind === "session") void manager.replaySession(n.sessionId, n.title); }),
    vscode.commands.registerCommand("levity.project.revealBrain", (n: ProjectNode) => {
      if (n?.kind === "session") void vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(path.join(manager.brainRoot, n.sessionId)));
    }),
    vscode.commands.registerCommand("levity.project.deleteSession", async (n: ProjectNode) => {
      if (n?.kind !== "session") return;
      await manager.deleteSession(n.sessionId, n.title);
      project.refresh();
    }),
    vscode.commands.registerCommand("levity.project.createRules", async () => {
      const ws = manager.workspaceFolder;
      if (!ws) return;
      const file = path.join(ws, "AGENTS.md");
      if (!fs.existsSync(file)) fs.writeFileSync(file, RULES_TEMPLATE, "utf8");
      await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
      project.refresh();
    }),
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
    vscode.commands.registerCommand("levity.openStudio", (focus?: StudioFocus) => manager.openStudio(focus && typeof focus === "object" && "tab" in focus ? focus : undefined)),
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

const RULES_TEMPLATE = `# AGENTS.md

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

function withPanel(manager: SessionManager, fn: (panel: ChatPanel) => unknown): void {
  const panel = manager.focusedPanel();
  if (panel) { void fn(panel); return; }
  void vscode.window.showInformationMessage(vscode.l10n.t("Open a Levity chat first."));
}

export function deactivate(): void { /* Ressourcen hängen an context.subscriptions */ }
