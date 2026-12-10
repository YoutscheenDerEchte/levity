// Randmarkierung „von agy geändert“: Zeilen, die agy in dieser VS-Code-Sitzung geschrieben hat,
// solange die Datei noch genau so aussieht. Plus „Mit agy beheben“ an Problemen.
import * as vscode from "vscode";
import { changedLines } from "./lineChanges";
import { pathKey } from "../util/paths";

interface Mark { after: string; lines: number[]; title: string; at: number }

const norm = (s: string) => s.replace(/\r\n/g, "\n");

export class AgentMarks implements vscode.Disposable {
  private marks = new Map<string, Mark>();
  private readonly deco: vscode.TextEditorDecorationType;
  private readonly subs: vscode.Disposable[] = [];

  constructor(extensionUri: vscode.Uri) {
    this.deco = vscode.window.createTextEditorDecorationType({
      gutterIconPath: vscode.Uri.joinPath(extensionUri, "media", "agent-line.svg"),
      gutterIconSize: "contain",
      overviewRulerColor: "#8b7cf6aa",
      overviewRulerLane: vscode.OverviewRulerLane.Left,
    });
    this.subs.push(
      vscode.window.onDidChangeVisibleTextEditors(() => this.refreshAll()),
      vscode.workspace.onDidChangeTextDocument((e) => this.refreshDoc(e.document)),
      vscode.workspace.onDidSaveTextDocument((d) => {
        // Gespeichert und anders als agys Fassung: Markierungen dieser Datei verwerfen
        const m = this.marks.get(pathKey(d.uri.fsPath));
        if (m && norm(d.getText()) !== norm(m.after)) { this.marks.delete(pathKey(d.uri.fsPath)); this.refreshDoc(d); }
      }),
      vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("levity.highlightAgentChanges")) this.refreshAll(); }),
    );
  }

  private get enabled(): boolean {
    return vscode.workspace.getConfiguration("levity").get<boolean>("highlightAgentChanges", true);
  }

  /** Nach einer Antwort: geänderte Dateien merken. */
  record(changes: { file: string; before: string | null | undefined; after: string | null }[], title: string): void {
    for (const c of changes) {
      if (c.after === null) { this.marks.delete(pathKey(c.file)); continue; }
      const lines = changedLines(c.before ?? null, c.after);
      if (lines.length) this.marks.set(pathKey(c.file), { after: c.after, lines, title, at: Date.now() });
    }
    this.refreshAll();
  }

  clear(): void {
    this.marks.clear();
    this.refreshAll();
  }

  private refreshAll(): void {
    for (const e of vscode.window.visibleTextEditors) this.apply(e);
  }

  private refreshDoc(doc: vscode.TextDocument): void {
    for (const e of vscode.window.visibleTextEditors) if (e.document === doc) this.apply(e);
  }

  private apply(editor: vscode.TextEditor): void {
    const m = this.enabled && editor.document.uri.scheme === "file" ? this.marks.get(pathKey(editor.document.uri.fsPath)) : undefined;
    if (!m || norm(editor.document.getText()) !== norm(m.after)) { editor.setDecorations(this.deco, []); return; }
    const hover = new vscode.MarkdownString(vscode.l10n.t("Changed by agy in \"{0}\" · {1}", m.title, new Date(m.at).toLocaleTimeString()));
    editor.setDecorations(this.deco, m.lines.filter((l) => l < editor.document.lineCount)
      .map((l) => ({ range: new vscode.Range(l, 0, l, 0), hoverMessage: hover })));
  }

  dispose(): void {
    this.deco.dispose();
    for (const s of this.subs) s.dispose();
  }
}

/** Glühbirne an Problemen: „Mit agy beheben“. */
export class FixWithAgyProvider implements vscode.CodeActionProvider {
  static readonly metadata: vscode.CodeActionProviderMetadata = { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] };

  provideCodeActions(doc: vscode.TextDocument, _range: vscode.Range, ctx: vscode.CodeActionContext): vscode.CodeAction[] {
    if (!vscode.workspace.getConfiguration("levity").get<boolean>("fixWithAgy", true)) return [];
    return ctx.diagnostics.slice(0, 3).map((d) => {
      const title = ctx.diagnostics.length > 1 ? vscode.l10n.t("Fix with agy: {0}", d.message.split("\n")[0].slice(0, 60)) : vscode.l10n.t("Fix with agy");
      const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
      action.command = { command: "levity.fixWithAgy", title, arguments: [doc.uri, d.range.start.line, d.message, d.source] };
      action.diagnostics = [d];
      return action;
    });
  }
}

/** Auftragstext für „Mit agy beheben“. */
export function fixPrompt(rel: string, line: number, message: string, source?: string): { text: string; ref: string } {
  const ref = `${rel}#L${line + 1}`;
  return { ref, text: `Fix this problem in @${ref}${source ? ` (reported by ${source})` : ""}:\n\n${message.trim()}` };
}
