// agy remote-control: Sitzungen dieses Rechners am Handy oder im Web weiterführen.
import { execFile } from "node:child_process";
import type { RemoteControlInfo } from "../shared/protocol";

/** Wertet die Ausgabe von `agy remote-control status` aus. */
export function parseRemoteStatus(text: string): RemoteControlInfo {
  const status = /Daemon status:\s*(.+)/i.exec(text)?.[1].trim().toLowerCase() ?? "";
  const instance = /Instance name:\s*(.+)/i.exec(text)?.[1].trim();
  const state: RemoteControlInfo["status"] = /not registered|unregistered/.test(status) ? "unregistered"
    : /running|active|started|connected/.test(status) ? "running"
    : /stopped|inactive|not running|disconnected/.test(status) ? "stopped" : "unknown";
  return { status: state, instance: instance && !/not assigned/i.test(instance) ? instance : undefined, text: text.trim() };
}

export function runRemote(agyPath: string, args: string[], timeoutMs = 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(agyPath, ["remote-control", ...args], {
      timeout: timeoutMs, windowsHide: true, env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: "true", NO_COLOR: "1" },
    }, (err, stdout, stderr) => {
      const out = `${stdout ?? ""}${stderr ?? ""}`.trim();
      if (err) reject(new Error(out || err.message)); else resolve(out);
    });
  });
}
