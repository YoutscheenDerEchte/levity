// Einfaches Baumlayout von oben nach unten (reine Funktion, testbar ohne DOM).
// Blätter werden nebeneinander gereiht, Eltern mittig über ihren Kindern.

export interface LayoutInput { id: string; parentId: string | null }
export interface LayoutOptions { nodeW: number; nodeH: number; gapX: number; gapY: number }
export interface LayoutResult {
  pos: Map<string, { x: number; y: number }>;
  edges: { from: string; to: string }[];
  width: number;
  height: number;
}

export const DEFAULT_LAYOUT: LayoutOptions = { nodeW: 250, nodeH: 104, gapX: 28, gapY: 64 };

export function layoutTree(nodes: LayoutInput[], o: LayoutOptions = DEFAULT_LAYOUT): LayoutResult {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string, string[]>();
  const roots: string[] = [];
  for (const n of nodes) {
    if (n.parentId && ids.has(n.parentId) && n.parentId !== n.id) {
      const arr = kids.get(n.parentId) ?? [];
      arr.push(n.id);
      kids.set(n.parentId, arr);
    } else {
      roots.push(n.id);
    }
  }

  const pos = new Map<string, { x: number; y: number }>();
  const edges: { from: string; to: string }[] = [];
  const seen = new Set<string>();
  let cursor = 0; // nächste freie x-Position für ein Blatt
  let maxDepth = 0;

  const place = (id: string, depth: number): number => {
    seen.add(id);
    maxDepth = Math.max(maxDepth, depth);
    const children = (kids.get(id) ?? []).filter((c) => !seen.has(c)); // Schutz vor Zyklen
    let x: number;
    if (!children.length) {
      x = cursor;
      cursor += o.nodeW + o.gapX;
    } else {
      const xs = children.map((c) => { edges.push({ from: id, to: c }); return place(c, depth + 1); });
      x = (xs[0] + xs[xs.length - 1]) / 2;
    }
    pos.set(id, { x, y: depth * (o.nodeH + o.gapY) });
    return x;
  };

  for (const r of roots) place(r, 0);
  const width = Math.max(0, cursor - o.gapX);
  const height = nodes.length ? (maxDepth + 1) * o.nodeH + maxDepth * o.gapY : 0;
  return { pos, edges, width, height };
}

/** Weiche Kurve von unten-Mitte des Elternknotens zu oben-Mitte des Kindes. */
export function edgePath(from: { x: number; y: number }, to: { x: number; y: number }, o: LayoutOptions = DEFAULT_LAYOUT): string {
  const x1 = from.x + o.nodeW / 2, y1 = from.y + o.nodeH;
  const x2 = to.x + o.nodeW / 2, y2 = to.y;
  const my = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
}
