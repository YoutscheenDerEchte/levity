// Prompt-Texte für die Kontext-Leiste (ohne vscode-Abhängigkeit).
import type { EditorContext } from "./protocol";

/** Zusätzliche Prompt-Blöcke für Auswahl und Probleme (Datei selbst geht als resource_link). */
export function contextTextBlocks(ctx: EditorContext, opts: { selection?: boolean; problems?: boolean }): string[] {
  const out: string[] = [];
  if (opts.selection && ctx.selection) {
    const s = ctx.selection;
    const lines = s.startLine === s.endLine ? `line ${s.startLine}` : `lines ${s.startLine}-${s.endLine}`;
    out.push(`Selected code in ${ctx.rel} (${lines}):\n\`\`\`${ctx.languageId}\n${s.text}\n\`\`\``);
  }
  if (opts.problems && ctx.problems.length) {
    out.push(`Problems reported by VS Code in ${ctx.rel}:\n` + ctx.problems.map((p) => `- line ${p.line} (${p.severity}): ${p.message}`).join("\n"));
  }
  return out;
}
