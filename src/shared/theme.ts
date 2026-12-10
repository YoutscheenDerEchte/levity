// Akzentfarben für die Einstellung levity.accent.
export const ACCENTS: Record<string, { brand: string; brand2: string }> = {
  feather: { brand: "#8b7cf6", brand2: "#5ec8e5" },
  ocean: { brand: "#3b82f6", brand2: "#22d3ee" },
  forest: { brand: "#22a06b", brand2: "#a3d977" },
  sunset: { brand: "#f97316", brand2: "#f43f5e" },
  mono: { brand: "#9ca3af", brand2: "#d1d5db" },
};

export function accentColors(name: string | undefined): { brand: string; brand2: string } {
  return ACCENTS[name ?? ""] ?? ACCENTS.feather;
}
