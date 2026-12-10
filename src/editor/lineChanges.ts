// Welche Zeilen der neuen Fassung sind neu oder geändert? (für die Randmarkierung „von agy geändert“)
// Ohne vscode-Abhängigkeit (testbar).

const MAX_CELLS = 4_000_000;

function lines(s: string): string[] {
  if (s === "") return [];
  const l = s.replace(/\r\n/g, "\n").split("\n");
  if (l[l.length - 1] === "") l.pop();
  return l;
}

/** Nullbasierte Zeilennummern in `after`, die in `before` so nicht vorkommen (LCS; bei Riesendateien grob). */
export function changedLines(before: string | null, after: string): number[] {
  const a = before === null ? [] : lines(before);
  const b = lines(after);
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const x = a.slice(s, ea), y = b.slice(s, eb);
  if (!y.length) return [];
  if (x.length * y.length > MAX_CELLS) return y.map((_, i) => s + i);
  // LCS-Tabelle, dann rückwärts die gemeinsamen Zeilen markieren
  const dp: Uint32Array[] = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const keep = new Set<number>();
  let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { keep.add(j); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const out: number[] = [];
  for (let k = 0; k < y.length; k++) if (!keep.has(k)) out.push(s + k);
  return out;
}
