// Rundgang durch Levity in einer eigenen, abgeschotteten VS-Code-Instanz.
//
//   npm run tour                      Rundgang (dunkel), Screenshots nach .tour/shots
//   npm run tour -- --theme light     helles Theme
//   npm run tour -- --live            zusätzlich echte agy-Anfrage (Sonnet, Denkstufe Low – verbraucht trotzdem Kontingent)
//   npm run tour -- --out media/screenshots --prefix dark-
//   npm run tour -- --skip catalog,usage   Schritte auslassen (sidebar, catalog, chat, usage, live)
//
// Die Instanz nutzt eigene Benutzer- und Erweiterungsordner unter .tour/ und installiert
// das neueste levity-*.vsix aus dem Projektordner (vorher `npm run package`).
// Sitzungen, die während des Rundgangs entstehen, werden am Ende wieder gelöscht.
// VS Code wird über `code` im PATH gefunden, sonst VSCODE_EXE=<Pfad zu Code.exe> setzen.
import { _electron as electron } from "playwright-core";
import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? (args[i + 1] ?? true) : def; };
const theme = opt("theme", "dark");
const live = args.includes("--live");
const outDir = path.resolve(root, opt("out", ".tour/shots"));
const prefix = opt("prefix", "");
const tourDir = path.join(root, ".tour");
const ud = path.join(tourDir, "user-data");
const extDir = path.join(tourDir, "extensions");
// Arbeitsordner neben dem Repo: nicht darin (sonst zeigt die Statusleiste dessen Git-Änderungen) und
// ohne Benutzernamen im Pfad (der landet sonst in Screenshots). Bei jedem Lauf frisch.
const ws = path.join(root, "..", "levity-tour-workspace");
fs.rmSync(ws, { recursive: true, force: true });
const skip = new Set(String(opt("skip", "")).split(",").filter(Boolean));
for (const d of [outDir, ud, extDir, ws]) fs.mkdirSync(d, { recursive: true });

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function codeExe() {
  if (process.env.VSCODE_EXE) return process.env.VSCODE_EXE;
  const finder = process.platform === "win32" ? "where" : "which";
  const cli = execFileSync(finder, ["code"], { encoding: "utf8" }).split(/\r?\n/).find(Boolean)?.trim();
  if (!cli) throw new Error("VS Code nicht gefunden – VSCODE_EXE setzen.");
  const real = fs.realpathSync(cli);
  // …/bin/code(.cmd) → …/Code.exe (Windows) bzw. …/code (Linux)
  const dir = path.dirname(path.dirname(real));
  for (const name of ["Code.exe", "code", "Code - Insiders.exe"]) {
    const p = path.join(dir, name);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  throw new Error(`Code-Programm neben ${real} nicht gefunden – VSCODE_EXE setzen.`);
}

function cliPath(exe) {
  const bin = path.join(path.dirname(exe), "bin");
  return process.platform === "win32" ? path.join(bin, "code.cmd") : path.join(bin, "code");
}

const vsix = fs.readdirSync(root).filter((f) => /^levity-.*\.vsix$/.test(f))
  .map((f) => ({ f, t: fs.statSync(path.join(root, f)).mtimeMs })).sort((a, b) => b.t - a.t)[0]?.f;
if (!vsix) throw new Error("Kein levity-*.vsix gefunden – erst `npm run package` ausführen.");

const exe = codeExe();
log("VS Code:", exe);
log("Installiere", vsix);
{
  const q = (a) => `"${a}"`;
  const cmd = [cliPath(exe), "--user-data-dir", ud, "--extensions-dir", extDir, "--install-extension", path.join(root, vsix), "--force"];
  // code.cmd braucht unter Windows eine Shell; Pfade mit Leerzeichen deshalb in Anführungszeichen
  if (process.platform === "win32") execSync(cmd.map(q).join(" "), { stdio: "inherit" });
  else execFileSync(cmd[0], cmd.slice(1), { stdio: "inherit" });
}

const settingsFile = path.join(ud, "User", "settings.json");
fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
fs.writeFileSync(settingsFile, JSON.stringify({
  "workbench.colorTheme": theme === "light" ? "Default Light Modern" : "Default Dark Modern",
  "window.dialogStyle": "custom",
  "telemetry.telemetryLevel": "off",
  "workbench.startupEditor": "none",
  "workbench.secondarySideBar.defaultVisibility": "hidden",
  "chat.commandCenter.enabled": false,
  "update.mode": "none", "levity.defaultThinking": "low",
}, null, 2));
fs.writeFileSync(path.join(ws, "README.md"), "# Levity tour workspace\n");

const app = await electron.launch({
  executablePath: exe,
  args: [`--user-data-dir=${ud}`, `--extensions-dir=${extDir}`, "--skip-welcome", "--skip-release-notes", "--disable-workspace-trust", "--new-window", ws],
  timeout: 60000,
});
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w?.setSize(1400, 900); w?.center(); }).catch(() => {});
const win = await app.firstWindow();
const sleep = (ms) => win.waitForTimeout(ms);
let n = 0;
const shots = [];
const shot = async (name) => {
  const file = path.join(outDir, `${prefix}${String(++n).padStart(2, "0")}-${name}.png`);
  await win.screenshot({ path: file });
  shots.push(file);
  log("Screenshot", path.relative(root, file));
};
const failures = [];
async function frameWith(sel, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    for (const f of win.frames()) { try { if (await f.$(sel)) return f; } catch {} }
    await sleep(500);
  }
  throw new Error(`Webview mit ${sel} nicht gefunden`);
}
async function step(name, fn) {
  if (skip.has(name)) return;
  try { await fn(); }
  catch (e) { failures.push(name); log("FEHLER bei", name, String(e?.message ?? e).split("\n")[0]); await shot(`fehler-${name}`).catch(() => {}); }
}
async function palette(cmd) { await win.keyboard.press("F1"); await sleep(600); await win.keyboard.type(cmd, { delay: 15 }); await sleep(900); await win.keyboard.press("Enter"); }
async function typeIn(chat, text) { const ta = chat.locator("textarea"); await ta.click(); await ta.fill(""); await ta.type(text, { delay: 15 }); }
async function submit(chat, text) {
  await typeIn(chat, text); await chat.locator("textarea").press("Enter"); await sleep(500);
  if ((await chat.locator("textarea").inputValue()).trim()) await chat.locator("textarea").press("Enter");
}
/** Testläufe schonen das Kontingent: Sonnet (sonst Hydrogen, je nach Konto) mit Denkstufe Low. */
async function cheapModel(chat) {
  const ta = chat.locator("textarea");
  const run = async (cmd, re) => {
    await ta.click(); await ta.fill(""); await ta.type(cmd, { delay: 15 }); await win.waitForTimeout(700);
    await ta.press("Enter"); await win.waitForTimeout(1500);
    if ((await ta.inputValue()).trim()) {
      await chat.locator(".slash-menu .slash-name, .slash-menu li").filter({ hasText: re }).first().click().catch(() => {});
      await win.waitForTimeout(800);
      if ((await ta.inputValue()).trim()) await ta.press("Enter");
      await win.waitForTimeout(1500);
    }
    await ta.fill("");
  };
  const bar = async () => (await chat.locator(".composer-bar").innerText()).replace(/\s+/g, " ");
  let model;
  for (const [name, re] of [["sonnet", /sonnet/i], ["hydrogen", /hydrogen/i]]) {
    if (!re.test(await bar())) await run(`/model ${name}`, re);
    if (re.test(await bar())) { model = re; break; }
  }
  await run("/effort low", /low/i);
  const b = await bar();
  if (!model || !/low/i.test(b)) throw new Error(`Sonnet/Hydrogen + Low nicht gesetzt: ${b}`);
}

const sessionIds = async (sb) => sb.locator(".sb-row[data-session]").evaluateAll((els) => els.map((e) => e.getAttribute("data-session")));

await win.waitForSelector(".monaco-workbench", { timeout: 60000 });
await sleep(3000);

let sb;
let before = new Set();
await step("sidebar", async () => {
  await win.locator('.activitybar [aria-label^="Levity"]').first().click();
  sb = await frameWith(".sb-brand");
  await sleep(4000);
  await sb.locator(".sb-seg button").nth(1).click().catch(() => {});
  await sleep(800);
  before = new Set(await sessionIds(sb));
  // Für Screenshots nur die Sitzungen dieses Arbeitsordners zeigen, nicht die eigene Liste
  await sb.locator(".sb-seg button").nth(0).click().catch(() => {});
  await sleep(800);
  await shot("sidebar");
});

await step("catalog", async () => {
  await palette("Levity: Browse Plugins");
  const cat = await frameWith(".cat-head");
  await cat.waitForSelector(".cat-card", { timeout: 40000 });
  await sleep(2000);
  await shot("catalog-plugins");
  await cat.locator(".cat-tab", { hasText: "MCP" }).click(); await sleep(1000);
  await shot("catalog-mcp");
  await win.keyboard.press("Control+w"); await sleep(800);
});

let chat;
await step("chat", async () => {
  await sb.locator(".sb-cta").click();
  chat = await frameWith("textarea", 60000);
  await sleep(6000);
  log("Neue Sitzung:", (await chat.locator(".composer-bar").innerText()).replace(/\s+/g, " "));
  await cheapModel(chat);
  await shot("chat-empty");
  await typeIn(chat, "/"); await sleep(1000); await shot("slash-menu");
  await chat.locator("textarea").fill(""); await win.keyboard.press("Escape");
});

await step("usage", async () => {
  await submit(chat, "/usage");
  await chat.waitForSelector(".usage-card", { timeout: 30000 });
  await sleep(2000);
  await shot("usage");
});

if (live) {
  await step("live", async () => {
    await submit(chat, "[Levity-Tour] Create notes.txt with one line 'Hello from Levity', then list the file names with `Get-ChildItem -Name` (or `ls` on Linux/macOS) and summarize in one sentence.");
    const t0 = Date.now();
    await sleep(4000);
    while (Date.now() - t0 < 240000) {
      const perm = chat.locator(".perm-actions button").first();
      if (await perm.count()) { await shot("permission"); await perm.click(); }
      if (!(await chat.locator(".send.stop").count()) && Date.now() - t0 > 10000) break;
      await sleep(2000);
    }
    await sleep(1500);
    await chat.locator(".chat-scroll").evaluate((el) => el.scrollTo(0, el.scrollHeight)).catch(() => {});
    await sleep(800);
    await shot("chat-live");
  });
}

await step("cleanup", async () => {
  await win.keyboard.press("Control+w"); await sleep(1500);
  await sb.locator(".sb-seg button").nth(1).click().catch(() => {}); await sleep(1000);
  const fresh = (await sessionIds(sb)).filter((id) => !before.has(id));
  log("Neue Sitzungen löschen:", fresh.length);
  const left = [];
  for (const id of fresh) {
    const row = sb.locator(`.sb-row[data-session="${id}"]`);
    for (let attempt = 0; attempt < 3 && (await row.count()); attempt++) {
      const del = row.locator(".sb-row-actions button").last();
      // Löschen ist gesperrt, solange die Sitzung noch arbeitet
      for (let i = 0; i < 60 && (await del.isDisabled()); i++) await sleep(1000);
      await row.hover(); await sleep(300);
      await del.click(); await sleep(800);
      await win.locator(".monaco-dialog-box .monaco-button").first().click();
      // agy löscht im Hintergrund – nicht vorher schließen, sonst bricht das Löschen ab
      for (let i = 0; i < 40 && (await row.count()); i++) await sleep(1000);
    }
    if (await row.count()) left.push(id);
  }
  if (left.length) throw new Error(`Nicht gelöscht: ${left.join(", ")}`);
});

await app.close();
log(`${shots.length} Screenshots in ${path.relative(root, outDir) || "."}${failures.length ? ` – Fehler: ${failures.join(", ")}` : ""}`);
process.exit(failures.length ? 1 : 0);
