import { memo, useMemo } from "react";
import MarkdownIt from "markdown-it";
import { post } from "../shared/vscode";
import { t } from "../shared/i18n";
import type { ChatToHost } from "../../src/shared/protocol";

// html:false → rohes HTML aus Modellantworten wird escaped (Schutz vor Einschleusung)
const md = new MarkdownIt({ html: false, linkify: true, breaks: false, typographer: false });

// agy verlinkt Dateien als file:///…; markdown-it lehnt file: standardmäßig ab und zeigt dann Rohtext.
// Erlaubt sind http(s), file, mailto und relative Ziele – geöffnet wird ohnehin nur über den Host (href="#").
md.validateLink = (url) => !/^\s*(javascript|vbscript|data):/i.test(url);

// Links: Dateilinks kurz anzeigen, alle Klicks an den Host geben
const defaultLinkOpen = md.renderer.rules.link_open ?? ((tokens, idx, opts, _env, self) => self.renderToken(tokens, idx, opts));
md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
  tokens[idx].attrSet("data-href", tokens[idx].attrGet("href") ?? "");
  tokens[idx].attrSet("href", "#");
  return defaultLinkOpen(tokens, idx, opts, env, self);
};

// Codeblöcke mit Sprachlabel + Kopierknopf
md.renderer.rules.fence = (tokens, idx) => {
  const tok = tokens[idx];
  const lang = (tok.info || "").trim().split(/\s+/)[0];
  const code = md.utils.escapeHtml(tok.content);
  return `<div class="md-code"><div class="md-code-head"><span>${md.utils.escapeHtml(lang || "text")}</span>` +
    `<button class="md-copy" data-copy="1" title="${md.utils.escapeHtml(t("Copy"))}">${md.utils.escapeHtml(t("Copy"))}</button></div><pre><code>${code}</code></pre></div>`;
};

function onClick(e: React.MouseEvent<HTMLDivElement>) {
  const target = e.target as HTMLElement;
  const a = target.closest("a[data-href]") as HTMLAnchorElement | null;
  if (a) {
    e.preventDefault();
    post<ChatToHost>({ type: "openLink", href: a.dataset.href ?? "" });
    return;
  }
  const btn = target.closest("button[data-copy]") as HTMLButtonElement | null;
  if (btn) {
    const code = btn.closest(".md-code")?.querySelector("code")?.textContent ?? "";
    // Zwischenablage der Webview kann gesperrt sein – dann kopiert der Host
    navigator.clipboard.writeText(code).catch(() => post<ChatToHost>({ type: "copy", text: code }));
    btn.textContent = "✓";
    setTimeout(() => { btn.textContent = t("Copy"); }, 1200);
  }
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const html = useMemo(() => md.render(text), [text]);
  return <div className="md" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
});
