// Findet die agy-Programmdatei: Einstellung → PATH → bekannte Installationsorte.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface AgyLocation { path: string; version?: string }

const isWin = process.platform === "win32";
const exe = isWin ? "agy.exe" : "agy";

export function candidatePaths(configured: string | undefined, env: NodeJS.ProcessEnv = process.env): string[] {
  const out: string[] = [];
  if (configured && configured.trim()) out.push(configured.trim());
  for (const dir of (env.PATH ?? env.Path ?? "").split(path.delimiter)) {
    if (dir) out.push(path.join(dir, exe));
  }
  const home = os.homedir();
  if (isWin && env.LOCALAPPDATA) {
    out.push(path.join(env.LOCALAPPDATA, "agy", "bin", exe));
    out.push(path.join(env.LOCALAPPDATA, "Antigravity", exe));
  }
  out.push(path.join(home, ".gemini", "bin", exe)); // Ort der offiziellen Google-Erweiterung
  out.push(path.join(home, ".local", "bin", exe));
  if (!isWin) out.push("/usr/local/bin/agy", "/opt/homebrew/bin/agy", "/usr/bin/agy");
  return [...new Set(out)];
}

export function readVersion(agyPath: string, timeoutMs = 15000): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(agyPath, ["--version"], {
      timeout: timeoutMs, windowsHide: true,
      env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
    }, (err, stdout) => {
      if (err) return resolve(undefined);
      const m = /(\d+\.\d+\.\d+)/.exec(String(stdout));
      resolve(m ? m[1] : String(stdout).trim() || undefined);
    });
  });
}

export async function locateAgy(configured: string | undefined): Promise<AgyLocation | undefined> {
  for (const p of candidatePaths(configured)) {
    try {
      if (!fs.statSync(p).isFile()) continue;
    } catch { continue; }
    const version = await readVersion(p);
    if (version) return { path: p, version };
  }
  return undefined;
}

/** Vergleicht "1.5.27" >= "1.5.0". */
export function versionAtLeast(v: string | undefined, min: string): boolean {
  if (!v) return false;
  const a = v.split(".").map((n) => parseInt(n, 10) || 0);
  const b = min.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}
