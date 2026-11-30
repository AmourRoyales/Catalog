// Client-safe helpers for building CAD catalogs by design code series —
// the letters a design code starts with, e.g. "LRS" for LRS-0012. No
// data/*.json import here (see lib/cad-constants.ts).
import type { CadDataset } from "@/lib/cad-constants";

/**
 * What each Luxe library code series holds, read from the tags of the
 * designs carrying it (e.g. LRS → "Solitaire Ring", LRE → "Eternity Ring").
 * Prefixes not listed here still work; they just show the bare code.
 */
export const LUXE_CODE_SERIES_LABEL: Record<string, string> = {
  LRS: "Ladies Solitaire Ring",
  LR: "Ladies Ring",
  LRE: "Ladies Eternity Ring",
  LRH: "Ladies Halo / Cluster Ring",
  MR: "Men's Ring",
  LE: "Ladies Earring",
  LP: "Ladies Pendant",
  LB: "Ladies Bracelet",
  MP: "Men's Pendant",
  MB: "Men's Bracelet",
  BN: "Bangle",
  NS: "Necklace Set – Necklace",
  NE: "Necklace Set – Earring",
  PS: "Pendant Set – Pendant",
  PE: "Pendant Set – Earring",
  TS: "Tanmaniya Set",
  TE: "Tanmaniya Set – Earring",
  NP: "Nose Pin",
};

export type CadCodeSeries = {
  key: string; // `${dataset}:${prefix}`, e.g. "luxe:LRS"
  dataset: CadDataset;
  prefix: string;
  label: string | null;
  count: number;
  types: string[];
};

/** Leading letters of a code, upper-cased: "LRS-0012" → "LRS", "Le-0652" → "LE". */
export function cadCodePrefix(code: string): string {
  return code.trim().match(/^[A-Za-z]+/)?.[0].toUpperCase() ?? "";
}

/**
 * The design number after the series letters, ignoring separators and
 * leading zeros: "LRS-0012" → 12, "LR- 0624" → 624, "NS-0049-B" → 49.
 */
export function cadCodeNumber(code: string): number | null {
  const digits = code.trim().replace(/^[A-Za-z]+/, "").match(/\d+/)?.[0];
  return digits ? Number(digits) : null;
}

export function cadCodeSeriesKey(dataset: CadDataset, code: string): string {
  return `${dataset}:${cadCodePrefix(code)}`;
}

export const CAD_CODE_SERIES_KEY_RE = /^(design|luxe):[A-Z]+$/;

/**
 * Code order inside a series: by number, then the full code, so
 * LRS-001 < LRS-002 < LRS-0010 and NS-0049 < NS-0049-B. `seriesOrder`
 * lists prefixes in the order they should come; unlisted prefixes follow
 * alphabetically.
 */
export function compareCadCodes(a: string, b: string, seriesOrder: string[] = []): number {
  const pa = cadCodePrefix(a), pb = cadCodePrefix(b);
  if (pa !== pb) {
    const ia = seriesOrder.indexOf(pa), ib = seriesOrder.indexOf(pb);
    if (ia !== ib) return (ia === -1 ? Infinity : ia) - (ib === -1 ? Infinity : ib);
    return pa.localeCompare(pb);
  }
  const na = cadCodeNumber(a), nb = cadCodeNumber(b);
  if (na !== nb) return (na ?? Infinity) - (nb ?? Infinity);
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** True when a code's number falls in [from, to]; either bound may be omitted. */
export function cadCodeInRange(code: string, from?: number, to?: number): boolean {
  if (from == null && to == null) return true;
  const n = cadCodeNumber(code);
  if (n == null) return false;
  return (from == null || n >= from) && (to == null || n <= to);
}
