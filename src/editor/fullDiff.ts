// agy liefert bei Änderungen oft nur den ersetzten Ausschnitt (oldText → newText).
// Für eine Vergleichsansicht mit der ganzen Datei wird vorher/nachher aus dem Datei-Inhalt rekonstruiert.
// Ohne vscode-Abhängigkeit (testbar).

export interface Edit { oldText?: string | null; newText: string }

const lf = (s: string) => s.replace(/\r\n/g, "\n");

/**
 * @param disk    aktueller Datei-Inhalt (undefined = Datei existiert nicht)
 * @param applied true: Änderung ist schon auf der Platte; false: noch nicht (Erlaubnis offen);
 *                undefined: unbekannt, beides versuchen
 * @returns ganze Datei vorher/nachher, oder undefined, wenn sich die Ausschnitte nicht zuordnen lassen
 */
export function reconstruct(disk: string | undefined, edits: Edit[], applied?: boolean): { before: string; after: string } | undefined {
  if (!edits.length) return undefined;
  const d = disk === undefined ? undefined : lf(disk);
  const es = edits.map((e) => ({ oldText: e.oldText == null ? e.oldText : lf(e.oldText), newText: lf(e.newText) }));

  // Ganze Datei schreiben (neu oder überschreiben): oldText fehlt
  if (es.length === 1 && es[0].oldText == null) {
    const n = es[0].newText;
    if (applied === true || (applied === undefined && d === n)) return { before: "", after: n }; // vorheriger Inhalt unbekannt
    return { before: d ?? "", after: n };
  }
  if (d === undefined) return undefined;

  const forward = (): { before: string; after: string } | undefined => {
    let cur = d;
    for (const e of es) {
      if (!e.oldText || !cur.includes(e.oldText)) return undefined;
      cur = cur.replace(e.oldText, () => e.newText);
    }
    return { before: d, after: cur };
  };
  const backward = (): { before: string; after: string } | undefined => {
    let cur = d;
    for (const e of [...es].reverse()) {
      if (e.oldText == null || !e.newText || !cur.includes(e.newText)) return undefined;
      cur = cur.replace(e.newText, () => e.oldText!);
    }
    return { before: cur, after: d };
  };
  if (applied === false) return forward();
  if (applied === true) return backward();
  return backward() ?? forward();
}
