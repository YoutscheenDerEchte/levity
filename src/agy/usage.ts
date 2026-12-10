// Liest das Kontingent über `agy usage --json` und bringt es in eine UI-freundliche Form.
import { execFile } from "node:child_process";
import type { UsageGroup } from "../shared/protocol";

export function parseUsage(json: string): UsageGroup[] {
  const data = JSON.parse(json);
  const groups: any[] = data?.command?.data?.groups ?? [];
  return groups.map((g) => ({
    name: String(g.name ?? ""),
    description: g.description,
    buckets: (g.buckets ?? []).map((b: any) => ({
      id: String(b.id ?? b.name),
      name: String(b.name ?? ""),
      window: String(b.window ?? ""),
      remainingFraction: typeof b.remaining_fraction === "number" ? b.remaining_fraction : 1,
      resetTime: b.reset_time,
      disabled: !!b.disabled,
      description: b.description,
    })),
  }));
}

export function fetchUsage(agyPath: string, timeoutMs = 30000): Promise<UsageGroup[]> {
  return new Promise((resolve, reject) => {
    execFile(agyPath, ["usage", "--json"], {
      timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
    }, (err, stdout, stderr) => {
      if (err) return reject(new Error(String(stderr || err.message).trim()));
      try { resolve(parseUsage(String(stdout))); } catch (e) { reject(e); }
    });
  });
}
