// Einstiegs-Assistent: Welcher Einrichtungsschritt fehlt noch? Ohne vscode-Abhängigkeit (testbar).
import type { SetupStep } from "../shared/protocol";

/** Offizielle Installationsbefehle (antigravity.google/docs/cli/install). */
export function installCommand(platform: NodeJS.Platform = process.platform): string {
  return platform === "win32"
    ? "irm https://antigravity.google/cli/install.ps1 | iex"
    : "curl -fsSL https://antigravity.google/cli/install.sh | bash";
}

/** Fehlertexte von agy, die auf eine fehlende oder abgelaufene Anmeldung hindeuten. */
const AUTH_RE = /not (?:logged|signed) in|unauthenticated|unauthori[sz]ed|authenticat(?:e|ion) (?:required|failed|needed)|auth[_ ]required|login required|please (?:log|sign) ?in|credentials? (?:not found|missing|expired|invalid)|token (?:expired|invalid)|\b401\b/i;

export function isAuthError(message: string | undefined): boolean {
  return !!message && AUTH_RE.test(message);
}

export function setupStep(s: { found: boolean; outdated: boolean; needsLogin: boolean }): SetupStep {
  if (s.outdated) return "update";
  if (!s.found) return "install";
  if (s.needsLogin) return "login";
  return "ready";
}
