// „Problem melden“: GitHub-Issue mit vorausgefüllten Versionsangaben. Nichts wird automatisch gesendet –
// der Browser zeigt das Formular, die Nutzerin oder der Nutzer entscheidet selbst.
export const ISSUES_URL = "https://github.com/YoutscheenDerEchte/levity/issues/new";

export interface IssueEnv { levity: string; agy?: string; vscode: string; os: string }

export function issueUrl(env: IssueEnv): string {
  const body = [
    "**What happened?**",
    "",
    "",
    "**What did you expect?**",
    "",
    "",
    "**Steps to reproduce**",
    "1. ",
    "",
    "---",
    `- Levity: ${env.levity}`,
    `- agy: ${env.agy ?? "not found"}`,
    `- VS Code: ${env.vscode}`,
    `- OS: ${env.os}`,
  ].join("\n");
  return `${ISSUES_URL}?${new URLSearchParams({ body }).toString()}`;
}
