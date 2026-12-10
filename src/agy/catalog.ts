// Katalog für Plugins und MCP-Server.
// Plugins: die öffentlichen Kataloge, die agy selbst für `agy plugin install name@katalog` nutzt.
// Levity lädt sie nur, wenn der Katalog geöffnet wird; es werden keine Daten mitgeschickt.
// MCP-Server: eine feste, kleine Empfehlungsliste (keine Netzabfrage).
import https from "node:https";
import { execFile } from "node:child_process";
import type { CatalogMcp, CatalogPlugin } from "../shared/protocol";

export const PLUGIN_CATALOGS = [
  { id: "antigravity-plugins-official", url: "https://www.gstatic.com/antigravity/plugins/marketplace.json", official: true },
  { id: "antigravity-plugins-partners", url: "https://www.gstatic.com/antigravity/plugins-partners/marketplace.json", official: false },
] as const;

/** Levity-Empfehlungen für die Softwareentwicklung (werden nur gezeigt, wenn sie im Katalog stehen). */
export const RECOMMENDED_PLUGINS = [
  "context7", "superpowers", "chrome-devtools-plugin", "modern-web-guidance-plugin", "google-developer-knowledge",
  "sentry", "supabase", "figma", "postman", "linear",
];

/** Bewährte MCP-Server ohne Konto. {workspace} wird beim Hinzufügen durch den Arbeitsordner ersetzt. */
export const RECOMMENDED_MCP: CatalogMcp[] = [
  { name: "playwright", title: "Playwright", description: "Control a real browser: open pages, click, fill forms, take screenshots.", command: ["npx", "-y", "@playwright/mcp@latest"], requires: "Node.js", homepage: "https://github.com/microsoft/playwright-mcp" },
  { name: "context7", title: "Context7", description: "Up-to-date library documentation and code examples.", url: "https://mcp.context7.com/mcp", homepage: "https://context7.com" },
  { name: "memory", title: "Memory", description: "A small knowledge graph the agent can remember facts in across sessions.", command: ["npx", "-y", "@modelcontextprotocol/server-memory"], requires: "Node.js", homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/memory" },
  { name: "sequential-thinking", title: "Sequential Thinking", description: "Structured step-by-step thinking for complex problems.", command: ["npx", "-y", "@modelcontextprotocol/server-sequential-thinking"], requires: "Node.js", homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking" },
  { name: "filesystem", title: "Filesystem", description: "Read and write files – limited to the current workspace folder.", command: ["npx", "-y", "@modelcontextprotocol/server-filesystem", "{workspace}"], requires: "Node.js", needsWorkspace: true, homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem" },
  { name: "fetch", title: "Fetch", description: "Load web pages and convert them to Markdown.", command: ["uvx", "mcp-server-fetch"], requires: "uv (Python)", homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/fetch" },
  { name: "git", title: "Git", description: "Read and search the Git history of the workspace repository.", command: ["uvx", "mcp-server-git", "--repository", "{workspace}"], requires: "uv (Python)", needsWorkspace: true, homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/git" },
  { name: "time", title: "Time", description: "Current time and time zone conversion.", command: ["uvx", "mcp-server-time"], requires: "uv (Python)", homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/time" },
];

const str = (v: unknown): string | undefined => typeof v === "string" && v.trim() ? v.trim() : undefined;
const list = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : [];
const httpsOnly = (v: unknown): string | undefined => { const s = str(v); return s && /^https:\/\//i.test(s) ? s : undefined; };

/** Einen marketplace.json-Katalog in eine schlanke Liste umwandeln (unbekannte Felder werden ignoriert). */
export function parseCatalog(json: string, marketplace: string, official: boolean): CatalogPlugin[] {
  const data = JSON.parse(json);
  const plugins: any[] = Array.isArray(data?.plugins) ? data.plugins : [];
  const out: CatalogPlugin[] = [];
  for (const p of plugins) {
    const name = str(p?.name);
    if (!name || !/^[\w.@-]+$/.test(name)) continue;
    out.push({
      name,
      marketplace,
      official,
      displayName: str(p.displayName) ?? name,
      description: str(p.description) ?? "",
      version: str(p.version),
      author: str(p.author?.name) ?? str(p.author),
      categories: list(p.category),
      keywords: list(p.keywords).slice(0, 12),
      homepage: httpsOnly(p.homepage) ?? httpsOnly(p.repository),
      logo: httpsOnly(p.logo),
      prompts: list(p.suggestedPrompts).slice(0, 3),
      hasMcp: !!p.mcpServers && typeof p.mcpServers === "object" && Object.keys(p.mcpServers).length > 0,
      recommended: RECOMMENDED_PLUGINS.includes(name),
    });
  }
  return out;
}

/** Befehl für `agy plugin install`. */
export function pluginInstallArgs(p: Pick<CatalogPlugin, "name" | "marketplace">): string[] {
  return ["plugin", "install", `${p.name}@${p.marketplace}`];
}

/** Befehl für `agy mcp add`; null, wenn ein Arbeitsordner nötig ist, aber fehlt. */
export function mcpCatalogArgs(m: CatalogMcp, workspace?: string): string[] | null {
  if (m.url) return ["mcp", "add", m.name, m.url];
  if (m.needsWorkspace && !workspace) return null;
  return ["mcp", "add", m.name, "--", ...(m.command ?? []).map((a) => a.replace("{workspace}", workspace ?? ""))];
}

function getText(url: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: timeoutMs, headers: { "User-Agent": "Levity-VSCode" } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); return; }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { body += c; if (body.length > 8 * 1024 * 1024) req.destroy(new Error("Catalog too large")); });
      res.on("end", () => resolve(body));
    });
    req.on("timeout", () => req.destroy(new Error("Timeout")));
    req.on("error", reject);
  });
}

/**
 * Rückfall unter Windows: lädt über .NET, das Proxy und Firmenzertifikate von Windows nutzt
 * (z. B. wenn ein Firmen-Proxy HTTPS mit eigenem Zertifikat prüft). Nur feste https-URLs aus PLUGIN_CATALOGS.
 */
function getTextWindows(url: string, timeoutMs: number): Promise<string> {
  if (!/^https:\/\/[\w./-]+$/.test(url)) return Promise.reject(new Error("Invalid URL"));
  const script = "$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;" +
    "$wc=New-Object Net.WebClient;if($wc.Proxy){$wc.Proxy.Credentials=[Net.CredentialCache]::DefaultNetworkCredentials};" +
    `$wc.Encoding=[Text.Encoding]::UTF8;$wc.Headers.Add('User-Agent','Levity-VSCode');$wc.DownloadString('${url}')`;
  return new Promise((resolve, reject) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, encoding: "utf8" },
      (err, out, errOut) => err ? reject(new Error(String(errOut || err.message).trim().split(/\r?\n/)[0])) : resolve(out));
  });
}

async function download(url: string, timeoutMs: number): Promise<string> {
  try {
    return await getText(url, Math.min(timeoutMs, 10000));
  } catch (e) {
    if (process.platform !== "win32") throw e;
    return getTextWindows(url, timeoutMs);
  }
}

let cache: { at: number; plugins: CatalogPlugin[]; errors: string[] } | undefined;
const CACHE_MS = 60 * 60 * 1000;

/** Beide Kataloge laden (1 Stunde zwischengespeichert). Ein fehlender Katalog ist kein Totalausfall. */
export async function fetchPluginCatalog(force = false, timeoutMs = 30000): Promise<{ plugins: CatalogPlugin[]; errors: string[] }> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache;
  const results = await Promise.allSettled(PLUGIN_CATALOGS.map(async (c) => parseCatalog(await download(c.url, timeoutMs), c.id, c.official)));
  const plugins: CatalogPlugin[] = [];
  const errors: string[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") plugins.push(...r.value);
    else errors.push(`${PLUGIN_CATALOGS[i].id}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
  });
  if (plugins.length) cache = { at: Date.now(), plugins, errors };
  return { plugins, errors };
}
