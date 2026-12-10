// Zeigt Dateiänderungen des Agenten in der Vergleichsansicht von VS Code.
// "vorher" und "nachher" werden als virtuelle Dokumente bereitgestellt.
import * as vscode from "vscode";
import { baseName, normalizeAgyPath } from "../util/paths";

export const DIFF_SCHEME = "levity-diff";

export class DiffContentProvider implements vscode.TextDocumentContentProvider {
  private contents = new Map<string, string>();
  private counter = 0;

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.contents.get(uri.query) ?? "";
  }

  private put(text: string, fileName: string): vscode.Uri {
    const key = String(++this.counter);
    this.contents.set(key, text);
    // Dateiname im Pfad, damit VS Code die Sprache (Syntaxfarben) erkennt
    return vscode.Uri.from({ scheme: DIFF_SCHEME, path: "/" + fileName, query: key });
  }

  async show(path: string, oldText: string | null | undefined, newText: string): Promise<void> {
    const file = normalizeAgyPath(path);
    const name = baseName(file);
    let before = oldText ?? "";
    if (oldText == null) {
      // Kein oldText geliefert: neue Datei → leer lassen
      before = "";
    }
    const left = this.put(before, name);
    const right = this.put(newText, name);
    await vscode.commands.executeCommand("vscode.diff", left, right, `${name} (Levity)`, { preview: true });
  }
}
