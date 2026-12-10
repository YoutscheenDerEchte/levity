// Vorläufiger Sitzungstitel aus der ersten Nachricht, bis agy einen eigenen Titel liefert.

export function provisionalTitle(text: string, max = 48): string | undefined {
  const line = text
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("```"));
  if (!line) return undefined;
  const clean = line
    .replace(/^\/(goal|teamwork|swarm|plan)\b\s*/i, "")
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || clean.startsWith("/")) return undefined;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}
