import * as XLSX from "xlsx";
import {
  CALCULATOR_LOCI,
  DRB345_TO_LOCUS,
  DR5X_PRESENCE_ANTIGEN,
  POPULATION_GROUP_KEYS,
  antigenFamily,
  normalizeAntigen,
  normalizeDr5xCell,
  normalizeNationality,
} from "@shared/hla";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ParsedAllele {
  locus: string;
  position: number;
  antigen: string;
}

export interface ParsedDonor {
  donorRef: string | null;
  nationality: string | null;
  alleles: ParsedAllele[];
}

export interface DonorParseResult {
  kind: "donor_typings";
  sheetName: string;
  donors: ParsedDonor[];
  detectedColumns: { header: string; locus: string; position: number }[];
  donorRefHeader: string | null;
  nationalityHeader: string | null;
  skippedRows: number;
  invalidCells: number;
  warnings: string[];
}

export interface ParsedFrequencyRow {
  populationGroup: string;
  locus: string;
  antigen: string;
  frequency: number;
  alleleCount: number | null;
  totalAlleles: number | null;
}

export interface FrequencyParseResult {
  kind: "frequency_table";
  sheetName: string;
  rows: ParsedFrequencyRow[];
  warnings: string[];
}

export type ParseResult = DonorParseResult | FrequencyParseResult;

export class ImportError extends Error {
  status = 400;
}

// ---------------------------------------------------------------------------
// Header detection
// ---------------------------------------------------------------------------

const DR5X_LOCI = new Set(["DR51", "DR52", "DR53"]);

/** Header names that identify a locus column, longest first so "DRB1" wins over "B". */
const LOCUS_HEADER_NAMES: { name: string; locus: string }[] = [
  ...Object.entries(DRB345_TO_LOCUS).map(([name, locus]) => ({ name, locus })),
  ...CALCULATOR_LOCI.map((locus) => ({ name: locus, locus })),
].sort((a, b) => b.name.length - a.name.length);

const DONOR_REF_HEADERS = new Set([
  "FILE", "FILENO", "FILENUMBER", "ID", "DONORID", "DONOR", "REF", "REFERENCE", "SAMPLE",
  "SAMPLEID", "CODE", "PATIENTID", "SUBJECT", "SUBJECTID", "NO", "SN", "SNO", "SERIAL", "DONORREF",
]);

const NATIONALITY_HEADERS = new Set([
  "NATIONALITY", "NAT", "ETHNICITY", "POPULATION", "POPULATIONGROUP", "GROUP", "COUNTRY", "ORIGIN", "ETHNICGROUP",
]);

const normalizeHeader = (raw: unknown): string =>
  String(raw ?? "")
    .toUpperCase()
    .replace(/HLA/g, "")
    .replace(/[^A-Z0-9]/g, "");

interface LocusColumn {
  index: number;
  header: string;
  locus: string;
  /** 1 or 2, or 0 when a single column holds both values ("01/02"). */
  position: number;
}

function detectLocusColumn(header: string): { locus: string; position: number } | null {
  const normalized = normalizeHeader(header);
  if (!normalized) return null;
  for (const { name, locus } of LOCUS_HEADER_NAMES) {
    if (!normalized.startsWith(name)) continue;
    const rest = normalized.slice(name.length);
    if (rest === "") return { locus, position: 0 };
    const m = rest.match(/^(?:SET|ALLELE|TYPE|TYPING|LOCUS|AG|ANTIGEN)?(0?1|0?2|12|I|II)$/);
    if (!m) continue;
    const pos = m[1] === "1" || m[1] === "01" || m[1] === "I" ? 1 : 2;
    return { locus, position: pos };
  }
  return null;
}

function findHeaderRow(rows: unknown[][]): { headerRowIndex: number; locusColumns: LocusColumn[] } | null {
  const limit = Math.min(rows.length, 10);
  for (let r = 0; r < limit; r++) {
    const row = rows[r] ?? [];
    const found: LocusColumn[] = [];
    row.forEach((cell, index) => {
      const header = String(cell ?? "").trim();
      const det = detectLocusColumn(header);
      if (det) found.push({ index, header, locus: det.locus, position: det.position });
    });
    if (found.length >= 2) return { headerRowIndex: r, locusColumns: found };
  }
  return null;
}

function isFrequencyTableHeader(row: unknown[]): boolean {
  const headers = new Set(row.map(normalizeHeader));
  const hasGroup = ["POPULATIONGROUP", "POPULATION", "GROUP", "ETHNICITY"].some((h) => headers.has(h));
  const hasAntigen = ["ANTIGEN", "ALLELE"].some((h) => headers.has(h));
  return hasGroup && headers.has("LOCUS") && hasAntigen && headers.has("FREQUENCY");
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export function parseWorkbook(buffer: Buffer, filename: string): ParseResult {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch (err) {
    throw new ImportError(`Could not read "${filename}" as a spreadsheet (.xlsx, .xls or .csv): ${(err as Error).message}`);
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new ImportError(`"${filename}" contains no worksheets.`);
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, blankrows: false });
  if (rows.length < 2) throw new ImportError(`Worksheet "${sheetName}" has no data rows.`);

  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    if (isFrequencyTableHeader(rows[r] ?? [])) return parseFrequencyTable(rows, r, sheetName);
  }

  const detected = findHeaderRow(rows);
  if (!detected) {
    throw new ImportError(
      `Could not recognise the layout of "${filename}". Expected either donor typings with two columns per locus ` +
        `(e.g. "HLA A SET1", "HLA A SET2", "HLA B SET1", ...) or a frequency table with columns ` +
        `population_group, locus, antigen, frequency.`,
    );
  }
  return parseDonorTypings(rows, detected.headerRowIndex, detected.locusColumns, sheetName);
}

function parseDonorTypings(
  rows: unknown[][],
  headerRowIndex: number,
  rawColumns: LocusColumn[],
  sheetName: string,
): DonorParseResult {
  const warnings: string[] = [];
  const headerRow = rows[headerRowIndex] ?? [];

  // Resolve duplicate positions (e.g. the registry file labels the second A column "SET12").
  const columns: LocusColumn[] = [];
  const taken = new Set<string>();
  for (const col of rawColumns) {
    if (col.position === 0) {
      columns.push(col);
      continue;
    }
    let position = col.position;
    if (taken.has(`${col.locus}:${position}`)) {
      const other = position === 1 ? 2 : 1;
      if (taken.has(`${col.locus}:${other}`)) {
        warnings.push(`Ignored column "${col.header}": locus ${col.locus} already has two columns.`);
        continue;
      }
      position = other;
    }
    taken.add(`${col.locus}:${position}`);
    columns.push({ ...col, position });
  }

  let donorRefIndex = -1;
  let nationalityIndex = -1;
  headerRow.forEach((cell, index) => {
    const normalized = normalizeHeader(cell);
    if (donorRefIndex === -1 && DONOR_REF_HEADERS.has(normalized)) donorRefIndex = index;
    if (nationalityIndex === -1 && NATIONALITY_HEADERS.has(normalized)) nationalityIndex = index;
  });
  if (nationalityIndex === -1) {
    throw new ImportError(
      'No nationality column found. Donor files need a column such as "NATIONALITY" (or "Population"/"Ethnicity") ' +
        "so donors can be assigned to a population group.",
    );
  }

  const donors: ParsedDonor[] = [];
  let skippedRows = 0;
  let invalidCells = 0;
  const invalidSamples: string[] = [];

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const alleles: ParsedAllele[] = [];
    for (const col of columns) {
      const raw = row[col.index];
      if (raw === null || raw === undefined || String(raw).trim() === "") continue;
      const values =
        col.position === 0 ? String(raw).split(/[\/,;|]/).map((v) => v.trim()).filter(Boolean).slice(0, 2) : [raw];
      values.forEach((value, i) => {
        const position = col.position === 0 ? i + 1 : col.position;
        const antigen = DR5X_LOCI.has(col.locus) ? normalizeDr5xCell(value, col.locus) : normalizeAntigen(value);
        if (antigen === null) {
          if (!DR5X_LOCI.has(col.locus)) {
            invalidCells++;
            if (invalidSamples.length < 10) invalidSamples.push(`row ${r + 1}, ${col.header}: "${String(value)}"`);
          }
          return;
        }
        alleles.push({ locus: col.locus, position, antigen });
      });
    }
    const donorRef = donorRefIndex === -1 ? null : row[donorRefIndex] == null ? null : String(row[donorRefIndex]).trim() || null;
    const nationality = normalizeNationality(row[nationalityIndex]);
    if (alleles.length === 0) {
      skippedRows++;
      continue;
    }
    donors.push({ donorRef, nationality, alleles });
  }

  if (donors.length === 0) throw new ImportError(`No donor rows with HLA typings were found in worksheet "${sheetName}".`);
  if (invalidCells > 0) {
    warnings.push(
      `${invalidCells} typing cell(s) could not be interpreted and were ignored (e.g. ${invalidSamples.slice(0, 3).join("; ")}).`,
    );
  }
  if (skippedRows > 0) warnings.push(`${skippedRows} row(s) without any HLA typing were skipped.`);
  const lociFound = Array.from(new Set(columns.map((c) => c.locus)));
  const missing = CALCULATOR_LOCI.filter((l) => !lociFound.includes(l));
  if (missing.length > 0) warnings.push(`No columns found for: ${missing.join(", ")}.`);

  return {
    kind: "donor_typings",
    sheetName,
    donors,
    detectedColumns: columns.map((c) => ({ header: c.header, locus: c.locus, position: c.position })),
    donorRefHeader: donorRefIndex === -1 ? null : String(headerRow[donorRefIndex]),
    nationalityHeader: String(headerRow[nationalityIndex]),
    skippedRows,
    invalidCells,
    warnings,
  };
}

function parseFrequencyTable(rows: unknown[][], headerRowIndex: number, sheetName: string): FrequencyParseResult {
  const header = (rows[headerRowIndex] ?? []).map(normalizeHeader);
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const groupIdx = col("POPULATIONGROUP", "POPULATION", "GROUP", "ETHNICITY");
  const locusIdx = col("LOCUS");
  const antigenIdx = col("ANTIGEN", "ALLELE");
  const freqIdx = col("FREQUENCY");
  const countIdx = col("ALLELECOUNT", "COUNT");
  const totalIdx = col("TOTALALLELES", "TOTAL");

  const warnings: string[] = [];
  const errors: string[] = [];
  const rowsOut: ParsedFrequencyRow[] = [];
  const seen = new Set<string>();
  const groupLookup = new Map(POPULATION_GROUP_KEYS.map((k) => [k.toUpperCase(), k]));
  const locusLookup = new Map<string, string>([
    ...CALCULATOR_LOCI.map((l) => [l, l] as [string, string]),
    ...Object.entries(DRB345_TO_LOCUS),
  ]);

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const rawGroup = String(row[groupIdx] ?? "").trim();
    const rawLocus = normalizeHeader(row[locusIdx]);
    const rawAntigen = row[antigenIdx];
    const rawFreq = row[freqIdx];
    if (!rawGroup && !rawLocus && (rawAntigen === null || rawAntigen === undefined)) continue;

    const populationGroup = groupLookup.get(rawGroup.toUpperCase());
    if (!populationGroup) {
      errors.push(`row ${r + 1}: unknown population group "${rawGroup}" (expected one of ${POPULATION_GROUP_KEYS.join(", ")})`);
      continue;
    }
    const locus = locusLookup.get(rawLocus);
    if (!locus) {
      errors.push(`row ${r + 1}: unknown locus "${String(row[locusIdx])}" (expected one of ${CALCULATOR_LOCI.join(", ")})`);
      continue;
    }
    const antigen = DR5X_LOCI.has(locus) ? normalizeDr5xCell(rawAntigen, locus) : normalizeAntigen(rawAntigen);
    if (!antigen) {
      errors.push(`row ${r + 1}: could not interpret antigen "${String(rawAntigen)}"`);
      continue;
    }
    const frequency = typeof rawFreq === "number" ? rawFreq : Number(String(rawFreq ?? "").replace("%", "").trim());
    if (!Number.isFinite(frequency) || frequency < 0) {
      errors.push(`row ${r + 1}: invalid frequency "${String(rawFreq)}"`);
      continue;
    }
    if (frequency > 1) {
      errors.push(`row ${r + 1}: frequency ${frequency} is greater than 1 — frequencies must be proportions (e.g. 0.078), not percentages`);
      continue;
    }
    const key = `${populationGroup}|${locus}|${antigen}`;
    if (seen.has(key)) {
      warnings.push(`row ${r + 1}: duplicate entry for ${populationGroup} ${locus} ${antigen} — later value used.`);
      const idx = rowsOut.findIndex((x) => `${x.populationGroup}|${x.locus}|${x.antigen}` === key);
      if (idx !== -1) rowsOut.splice(idx, 1);
    }
    seen.add(key);
    const toInt = (v: unknown) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 ? n : null;
    };
    rowsOut.push({
      populationGroup,
      locus,
      antigen,
      frequency,
      alleleCount: countIdx === -1 ? null : toInt(row[countIdx]),
      totalAlleles: totalIdx === -1 ? null : toInt(row[totalIdx]),
    });
  }

  if (errors.length > 0) {
    const shown = errors.slice(0, 8).join("; ");
    throw new ImportError(`Frequency table has ${errors.length} invalid row(s): ${shown}${errors.length > 8 ? "; …" : ""}`);
  }
  if (rowsOut.length === 0) throw new ImportError(`Frequency table in worksheet "${sheetName}" has no valid rows.`);

  // The calculation falls back to the "Other" group for any group without its own frequencies, so a
  // table is only usable if it covers every group or provides "Other".
  const groupsPresent = new Set(rowsOut.map((r) => r.populationGroup));
  const missingGroups = POPULATION_GROUP_KEYS.filter((g) => !groupsPresent.has(g));
  if (missingGroups.length > 0 && !groupsPresent.has("Other")) {
    throw new ImportError(
      `Frequency table has no rows for ${missingGroups.join(", ")} and no "Other" group to fall back on. ` +
        `Add rows for every population group, or include an "Other" group.`,
    );
  }
  if (missingGroups.length > 0) {
    warnings.push(`No frequencies for ${missingGroups.join(", ")} — the calculator will use the "Other" group for them.`);
  }
  return { kind: "frequency_table", sheetName, rows: rowsOut, warnings };
}

// ---------------------------------------------------------------------------
// Frequency derivation from donor typings
// ---------------------------------------------------------------------------

export interface DonorForDerivation {
  nationality: string | null;
  alleles: { locus: string; antigen: string }[];
}

export interface DerivedFrequencyRow {
  populationGroup: string;
  locus: string;
  antigen: string;
  frequency: number;
  alleleCount: number;
  totalAlleles: number;
}

export interface DerivationSummary {
  includedDonors: number;
  unmappedDonors: number;
  donorsPerGroup: Record<string, number>;
  unmappedNationalities: { nationality: string; count: number }[];
  lociCovered: string[];
}

/**
 * Resolves a nationality code to a population group: explicit mapping first, then a direct
 * match against the group names themselves (so files that already say "Kuwaiti" work).
 */
export function resolvePopulationGroup(nationality: string | null, mapping: Map<string, string>): string | null {
  if (!nationality) return null;
  const mapped = mapping.get(nationality);
  if (mapped) return mapped;
  const direct = POPULATION_GROUP_KEYS.find((k) => k.toUpperCase() === nationality.toUpperCase());
  return direct ?? null;
}

/**
 * Allele frequency = number of typing cells carrying the antigen ÷ number of typed cells for
 * that locus in the group (each donor contributes up to two cells per locus). Allele-level
 * values ("02:01") are also counted towards their two-digit family ("02"). For DR51/52/53 the
 * denominator is 2 × the number of donors typed at DRB1, because absence of DRB3/4/5 is a
 * valid (untyped-looking) state.
 */
export function deriveFrequencies(
  donorRows: DonorForDerivation[],
  mapping: Map<string, string>,
): { rows: DerivedFrequencyRow[]; summary: DerivationSummary } {
  type Counts = Map<string, number>;
  const counts = new Map<string, Map<string, Counts>>(); // group -> locus -> antigen -> n
  const totals = new Map<string, Map<string, number>>(); // group -> locus -> typed cells
  const drb1Donors = new Map<string, number>(); // group -> donors typed at DRB1
  const donorsPerGroup: Record<string, number> = {};
  const unmapped = new Map<string, number>();
  let unmappedDonors = 0;

  const bump = (group: string, locus: string, antigen: string, by = 1) => {
    let byLocus = counts.get(group);
    if (!byLocus) counts.set(group, (byLocus = new Map()));
    let byAntigen = byLocus.get(locus);
    if (!byAntigen) byLocus.set(locus, (byAntigen = new Map()));
    byAntigen.set(antigen, (byAntigen.get(antigen) ?? 0) + by);
  };
  const bumpTotal = (group: string, locus: string) => {
    let byLocus = totals.get(group);
    if (!byLocus) totals.set(group, (byLocus = new Map()));
    byLocus.set(locus, (byLocus.get(locus) ?? 0) + 1);
  };

  for (const donor of donorRows) {
    const group = resolvePopulationGroup(donor.nationality, mapping);
    if (!group) {
      unmappedDonors++;
      const key = donor.nationality ?? "(blank)";
      unmapped.set(key, (unmapped.get(key) ?? 0) + 1);
      continue;
    }
    donorsPerGroup[group] = (donorsPerGroup[group] ?? 0) + 1;
    if (donor.alleles.some((a) => a.locus === "DRB1")) drb1Donors.set(group, (drb1Donors.get(group) ?? 0) + 1);

    for (const { locus, antigen } of donor.alleles) {
      if (DR5X_LOCI.has(locus)) {
        const presence = DR5X_PRESENCE_ANTIGEN[locus];
        bump(group, locus, antigen);
        if (antigen !== presence) {
          bump(group, locus, presence);
          const star = antigen.indexOf("*");
          const colon = antigen.indexOf(":");
          if (star !== -1 && colon !== -1) bump(group, locus, antigen.slice(0, colon)); // "5*01:01" -> "5*01"
        }
        continue;
      }
      bump(group, locus, antigen);
      const family = antigenFamily(antigen);
      if (family !== antigen) bump(group, locus, family);
      bumpTotal(group, locus);
    }
  }

  const rows: DerivedFrequencyRow[] = [];
  const lociCovered = new Set<string>();
  counts.forEach((byLocus, group) => {
    byLocus.forEach((byAntigen, locus) => {
      const total = DR5X_LOCI.has(locus) ? 2 * (drb1Donors.get(group) ?? 0) : (totals.get(group)?.get(locus) ?? 0);
      if (total <= 0) return;
      lociCovered.add(locus);
      byAntigen.forEach((n, antigen) => {
        rows.push({ populationGroup: group, locus, antigen, frequency: n / total, alleleCount: n, totalAlleles: total });
      });
    });
  });
  rows.sort(
    (a, b) =>
      POPULATION_GROUP_KEYS.indexOf(a.populationGroup) - POPULATION_GROUP_KEYS.indexOf(b.populationGroup) ||
      CALCULATOR_LOCI.indexOf(a.locus as (typeof CALCULATOR_LOCI)[number]) - CALCULATOR_LOCI.indexOf(b.locus as (typeof CALCULATOR_LOCI)[number]) ||
      a.antigen.localeCompare(b.antigen, undefined, { numeric: true }),
  );

  return {
    rows,
    summary: {
      includedDonors: donorRows.length - unmappedDonors,
      unmappedDonors,
      donorsPerGroup,
      unmappedNationalities: Array.from(unmapped, ([nationality, count]) => ({ nationality, count })).sort((a, b) => b.count - a.count),
      lociCovered: CALCULATOR_LOCI.filter((l) => lociCovered.has(l)),
    },
  };
}
