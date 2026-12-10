// Erkennt agys Meldung "Eligibility check failed" (Konto darf Antigravity nicht nutzen) und zieht den Bestätigungs-Link heraus.
export interface EligibilityIssue { kind: "age" | "verify" | "other"; url?: string }

export const AGE_HELP_URL = "https://myaccount.google.com/personal-info";

export function eligibilityIssue(message: string | undefined): EligibilityIssue | undefined {
  if (!message || !/not eligible|eligibility check failed/i.test(message)) return undefined;
  const url = /https:\/\/accounts\.google\.com\/[^\s"'<>)]+/.exec(message)?.[0];
  const kind = /\b18\b|verif(?:y|ied) your age|age verification/i.test(message) ? "age"
    : /verify your account/i.test(message) || url ? "verify" : "other";
  return { kind, url };
}
