// Service layer: turning uploaded spreadsheets and stored donor typings into frequency datasets.
import { deriveFrequencies, parseWorkbook, ImportError, type DerivationSummary } from "./hla-import";
import * as storage from "./storage";
import { db, type Tx } from "./db";
import type { FrequencyDataset } from "@shared/schema";

export interface DeriveOptions {
  name?: string;
  description?: string;
  activate: boolean;
  /** Run inside an existing transaction (donor upload = insert batch + derive atomically). */
  tx?: Tx;
}

export interface DeriveResult {
  dataset: FrequencyDataset;
  summary: DerivationSummary;
}

const formatCount = (n: number) => n.toLocaleString("en-US");

/** Builds a new frequency dataset from ALL donors currently stored, using the current nationality mapping. */
export async function deriveDatasetFromDonors(options: DeriveOptions): Promise<DeriveResult> {
  const executor = options.tx ?? db;
  const donors = await storage.getAllDonorsWithAlleles(executor);
  if (donors.length === 0) throw new ImportError("There are no donor typings in the database to derive frequencies from.");
  const mapping = await storage.getNationalityMap(executor);
  const { rows, summary } = deriveFrequencies(donors, mapping);
  if (rows.length === 0) {
    throw new ImportError(
      "No donors could be assigned to a population group. Map the nationalities to population groups first, then recompute.",
    );
  }
  const batchIds = Array.from(new Set(donors.map((d) => d.batchId))).sort((a, b) => a - b);
  const batches = await storage.listDonorBatches(executor);
  const files = batches.filter((b) => batchIds.includes(b.id)).map((b) => b.sourceFile);
  const name = options.name?.trim() || `Donor registry — ${formatCount(summary.includedDonors)} donors`;
  const description =
    options.description ??
    `Allele frequencies derived from ${formatCount(summary.includedDonors)} donor typings` +
      (summary.unmappedDonors > 0 ? ` (${formatCount(summary.unmappedDonors)} donors excluded: nationality not mapped)` : "") +
      `. Source file(s): ${files.join(", ")}. Frequency = allele count ÷ typed alleles per group and locus; ` +
      `DR51/52/53 use 2 × DRB1-typed donors as denominator.`;
  const dataset = await storage.createDataset(
    {
      name,
      description,
      sourceType: "donor_typings",
      sourceFile: files.join(", "),
      donorCount: summary.includedDonors,
      unmappedDonorCount: summary.unmappedDonors,
      derivedFromBatchIds: batchIds,
    },
    rows,
    options.activate,
    options.tx,
  );
  return { dataset, summary };
}

export interface UploadResult {
  kind: "donor_typings" | "frequency_table";
  dataset: FrequencyDataset;
  batch?: { id: number; donorCount: number };
  summary?: DerivationSummary;
  warnings: string[];
  detectedColumns?: { header: string; locus: string; position: number }[];
  frequencyRows?: number;
}

/** Imports an uploaded spreadsheet: donor typings are stored and a new dataset is derived; frequency tables become a dataset directly. */
export async function importUpload(buffer: Buffer, filename: string, options: { activate: boolean; notes: string | null }): Promise<UploadResult> {
  const parsed = parseWorkbook(buffer, filename);

  if (parsed.kind === "donor_typings") {
    // One transaction: if derivation fails, the donors are not kept (a retry would otherwise duplicate them).
    const { batch, dataset, summary } = await db.transaction(async (tx) => {
      const batch = await storage.insertDonorBatch(filename, options.notes, parsed.donors, tx);
      const derived = await deriveDatasetFromDonors({ activate: options.activate, tx });
      return { batch, ...derived };
    });
    return {
      kind: "donor_typings",
      dataset,
      batch: { id: batch.id, donorCount: batch.donorCount },
      summary,
      warnings: parsed.warnings,
      detectedColumns: parsed.detectedColumns,
    };
  }

  const groups = Array.from(new Set(parsed.rows.map((r) => r.populationGroup)));
  const loci = Array.from(new Set(parsed.rows.map((r) => r.locus)));
  const dataset = await storage.createDataset(
    {
      name: `Frequency table — ${filename}`,
      description:
        `${formatCount(parsed.rows.length)} frequency rows uploaded from "${filename}" (worksheet "${parsed.sheetName}"). ` +
        `Groups: ${groups.join(", ")}. Loci: ${loci.join(", ")}.` +
        (options.notes ? ` Notes: ${options.notes}` : ""),
      sourceType: "frequency_table",
      sourceFile: filename,
    },
    parsed.rows,
    options.activate,
  );
  return { kind: "frequency_table", dataset, warnings: parsed.warnings, frequencyRows: parsed.rows.length };
}
