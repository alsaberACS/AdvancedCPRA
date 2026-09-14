// Shared HLA constants and value normalisation used by the server (imports, frequency
// derivation) and the client (labels, coverage warnings).

/** Population groups in display order — the same keys the calculator weights use. */
export const POPULATION_GROUPS = [
  { key: "Kuwaiti", description: "Kuwaiti nationals" },
  { key: "Other Arab", description: "Non-Kuwaiti Arab nationalities (Egypt, Syria, Jordan, ...)" },
  { key: "South Asian", description: "India, Bangladesh, Pakistan, Sri Lanka, Nepal, Afghanistan" },
  { key: "Southeast Asian", description: "Philippines, Indonesia, ..." },
  { key: "Other", description: "All other or unspecified nationalities" },
] as const;

export type PopulationGroupKey = (typeof POPULATION_GROUPS)[number]["key"];
export const POPULATION_GROUP_KEYS: string[] = POPULATION_GROUPS.map((g) => g.key);

/** Default ethnic weights used by the calculator (must stay in sync with the calculator page). */
export const DEFAULT_ETHNIC_WEIGHTS: Record<string, number> = {
  Kuwaiti: 0.4,
  "Other Arab": 0.3,
  "South Asian": 0.2,
  "Southeast Asian": 0.08,
  Other: 0.02,
};

/** Loci known to the calculator, in display order. */
export const CALCULATOR_LOCI = [
  "A",
  "B",
  "BW",
  "C",
  "DRB1",
  "DQB1",
  "DQA1",
  "DPB1",
  "DPA1",
  "DR51",
  "DR52",
  "DR53",
] as const;
export type CalculatorLocus = (typeof CALCULATOR_LOCI)[number];

/** Loci whose presence in a donor file marks a DR51/52/53 antigen (DRB5 = DR51, DRB3 = DR52, DRB4 = DR53). */
export const DRB345_TO_LOCUS: Record<string, CalculatorLocus> = {
  DRB3: "DR52",
  DRB4: "DR53",
  DRB5: "DR51",
};

/** Broad antigen key recorded when a DRB3/4/5 gene is simply present. */
export const DR5X_PRESENCE_ANTIGEN: Record<string, string> = {
  DR51: "51",
  DR52: "52",
  DR53: "53",
};

/** Number prefix used by the calculator's DR51/52/53 allele-level options ("5*01:01", "3*02", "4*01"). */
export const DR5X_ALLELE_PREFIX: Record<string, string> = {
  DR51: "5",
  DR52: "3",
  DR53: "4",
};

/** Default mapping of nationality codes found in the donor registry file to population groups. */
export const DEFAULT_NATIONALITY_MAPPING: Record<string, PopulationGroupKey> = {
  K: "Kuwaiti",
  KUWAITI: "Kuwaiti",
  KWT: "Kuwaiti",
  EGY: "Other Arab",
  SYRIAN: "Other Arab",
  JOR: "Other Arab",
  SAUDI: "Other Arab",
  LEBANESE: "Other Arab",
  YEM: "Other Arab",
  BAHRAINI: "Other Arab",
  IRAQI: "Other Arab",
  PALESTINIAN: "Other Arab",
  TUNISIAN: "Other Arab",
  IND: "South Asian",
  BANGLADISH: "South Asian",
  PAK: "South Asian",
  SRI: "South Asian",
  NEPALI: "South Asian",
  AFGHANI: "South Asian",
  PHL: "Southeast Asian",
  INDONESIAN: "Southeast Asian",
  NK: "Other",
  BRITISH: "Other",
  USA: "Other",
  AMERICAN: "Other",
  TGO: "Other",
  FARNCE: "Other",
  GHANI: "Other",
  SUMALI: "Other",
  NETHERLAND: "Other",
};

/** Upper-cases and collapses whitespace in a nationality code ("  Syrian " -> "SYRIAN"). */
export function normalizeNationality(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim().replace(/\s+/g, " ").toUpperCase();
  return value.length > 0 ? value : null;
}

/**
 * Normalises a raw typing cell into the antigen key format the calculator uses:
 *  - numbers / digit strings are zero-padded to two digits ("1" -> "01", 24 -> "24")
 *  - allele strings keep two fields, each zero-padded ("2:1" -> "02:01", "A*02:01:01" -> "02:01")
 *  - locus prefixes ("A*", "HLA-B*", "DRB1*") and expression suffixes ("N", "L") are removed
 * Returns null for blank cells and for values that cannot be interpreted.
 */
export function normalizeAntigen(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  let value = String(raw).trim().toUpperCase();
  if (value.length === 0) return null;
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw < 0) return null;
    return raw < 10 ? `0${raw}` : String(raw);
  }
  value = value.replace(/^HLA[-\s]*/, "").replace(/^[A-Z]+\d*\*/, "");
  // "02:01:01N" -> fields ["02", "01", "01N"]
  const match = value.match(/^(\d+)(?::(\d+))?(?::\d+)*[A-Z]?$/);
  if (!match) return null;
  const pad = (s: string) => (s.length < 2 ? s.padStart(2, "0") : s);
  const first = pad(match[1]);
  return match[2] ? `${first}:${pad(match[2])}` : first;
}

/**
 * Normalises a DRB3/DRB4/DRB5 cell. Registry files usually mark presence with the literal
 * text "DRB3" (or "X", "POS", "1"); typed files may contain an allele such as "DRB3*01:01".
 * Returns the antigen key for the mapped DR5x locus, or null when the cell is blank.
 */
export function normalizeDr5xCell(raw: unknown, locus: string): string | null {
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim().toUpperCase();
  if (value.length === 0) return null;
  const negative = /^(NEG|NEGATIVE|NO|NONE|ABSENT|-|0|N\/A|NA|NT)$/;
  if (negative.test(value)) return null;
  // Accepts registry forms (DRB3*01:01, DRB3 01:01) and the calculator's own form (3*01:01) alike.
  const alleleMatch = value.match(/^(?:HLA[-\s]*)?(?:DRB[345]|DR5[123]|[345])?\s*\*?\s*(\d{1,2})(?::(\d{1,2}))?(?::\d+)*[A-Z]?$/);
  // A bare number ("1") is treated as a presence flag; "*" or a two-field "01:01" means an allele.
  if (alleleMatch && (value.includes("*") || value.includes(":"))) {
    const prefix = DR5X_ALLELE_PREFIX[locus];
    const first = alleleMatch[1].padStart(2, "0");
    const second = alleleMatch[2] ? `:${alleleMatch[2].padStart(2, "0")}` : "";
    return `${prefix}*${first}${second}`;
  }
  return DR5X_PRESENCE_ANTIGEN[locus] ?? null;
}

/** "02:01" -> "02"; "02" -> "02". Used to aggregate allele-level counts into their 2-digit family. */
export function antigenFamily(antigen: string): string {
  const idx = antigen.indexOf(":");
  return idx === -1 ? antigen : antigen.slice(0, idx);
}

/** Formats a locus/antigen pair for display, e.g. "A 02:01" -> "A*02:01", "DR52 52" -> "DR52". */
export function formatAntigen(locus: string, antigen: string): string {
  if (locus.startsWith("DR5") && antigen === DR5X_PRESENCE_ANTIGEN[locus]) return locus;
  return `${locus}*${antigen}`;
}
