// Ziel-Modus (/goal): agy treibt den Agenten weiter, bis er <!-- GOAL_COMPLETE --> (oder
// <!-- GOAL_CANCELLED -->) in seine Antwort schreibt. Levity erkennt das im Chat-Verlauf.

export const GOAL_COMPLETE = /<!--\s*GOAL_COMPLETE\s*-->/;
export const GOAL_CANCELLED = /<!--\s*GOAL_CANCELLED\s*-->/;

export type GoalStatus = "running" | "paused" | "done" | "cancelled";

/** Ziel-Text aus einer Nutzernachricht ("/goal <text>"), sonst undefined. */
export function goalText(userText: string): string | undefined {
  const m = /^\s*\/goal(?:\s+([\s\S]*))?$/.exec(userText);
  return m ? (m[1] ?? "").trim() : undefined;
}

/** Marker aus der Antwort entfernen und melden, welcher drin war. */
export function stripGoalMarkers(text: string): { text: string; marker?: "done" | "cancelled" } {
  const marker = GOAL_COMPLETE.test(text) ? "done" : GOAL_CANCELLED.test(text) ? "cancelled" : undefined;
  if (!marker) return { text };
  return { text: text.replace(new RegExp(GOAL_COMPLETE.source, "g"), "").replace(new RegExp(GOAL_CANCELLED.source, "g"), "").trimEnd(), marker };
}

export interface GoalInfo { text: string; status: GoalStatus; index: number }

/**
 * Aktuelles Ziel aus dem Verlauf: die letzte "/goal"-Nachricht und was danach kam.
 * items: vereinfachte Einträge (Rolle + Text) in Reihenfolge.
 */
export function currentGoal(items: { kind: string; text?: string }[], busy: boolean): GoalInfo | undefined {
  let idx = -1;
  let text = "";
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind !== "user" || it.text === undefined) continue;
    const g = goalText(it.text);
    if (g !== undefined) { idx = i; text = g; break; }
  }
  if (idx < 0) return undefined;
  let status: GoalStatus = busy ? "running" : "paused";
  for (let i = idx + 1; i < items.length; i++) {
    const it = items[i];
    if (it.kind === "user" && it.text !== undefined && goalText(it.text) !== undefined) break;
    if (it.kind === "text" && it.text) {
      if (GOAL_COMPLETE.test(it.text)) status = "done";
      else if (GOAL_CANCELLED.test(it.text)) status = "cancelled";
    }
  }
  return { text, status, index: idx };
}
