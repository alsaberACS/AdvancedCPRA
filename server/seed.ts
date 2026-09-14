// Idempotent start-up seed: population groups, default nationality mapping, the built-in
// frequency table (dataset #1) and the donor registry spreadsheet (dataset #2, active).
import fs from "fs";
import path from "path";
import { builtinAlleleFrequencies } from "@shared/builtin-frequencies";
import { DEFAULT_NATIONALITY_MAPPING, POPULATION_GROUPS } from "@shared/hla";
import { db, pool } from "./db";
import { nationalityMappings } from "@shared/schema";
import { parseWorkbook } from "./hla-import";
import { deriveDatasetFromDonors } from "./datasets";
import * as storage from "./storage";

export const SEED_DONOR_FILE = path.resolve(process.cwd(), "server/seed-data/hla-donor-typings.xlsx");
export const BUILTIN_DATASET_NAME = "Built-in reference table";

function log(message: string) {
  console.log(`[seed] ${message}`);
}

// Session-level advisory lock so concurrently starting instances (autoscale) never seed twice.
const SEED_LOCK_KEY = 727_001;

export async function seedIfNeeded(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [SEED_LOCK_KEY]);
    try {
      await seedLocked();
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [SEED_LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}

async function seedLocked(): Promise<void> {
  await storage.ensurePopulationGroups(POPULATION_GROUPS.map((g) => ({ key: g.key, description: g.description })));

  // Default mappings only fill gaps — user edits are never overwritten.
  await db
    .insert(nationalityMappings)
    .values(Object.entries(DEFAULT_NATIONALITY_MAPPING).map(([nationality, populationGroup]) => ({ nationality, populationGroup })))
    .onConflictDoNothing();

  // Each step is checked separately so a failed start-up (e.g. donor import) is retried next time
  // instead of leaving the database stuck with only the built-in table.
  if ((await storage.countDatasets()) === 0) {
    await seedBuiltinDataset();
  }
  if ((await storage.countDonors()) === 0 && (await storage.countDatasetsOfType("donor_typings")) === 0) {
    await seedDonorRegistry();
  }
}

async function seedBuiltinDataset(): Promise<void> {
  log("no frequency datasets found — creating the built-in table");
  const builtinRows = Object.entries(builtinAlleleFrequencies).flatMap(([populationGroup, loci]) =>
    Object.entries(loci).flatMap(([locus, antigens]) =>
      Object.entries(antigens).map(([antigen, frequency]) => ({ populationGroup, locus, antigen, frequency })),
    ),
  );
  const builtin = await storage.createDataset(
    {
      name: BUILTIN_DATASET_NAME,
      description:
        "The allele frequency table that was hard-coded in the original calculator (illustrative values, 4-digit allele keys). " +
        "Kept for traceability and comparison.",
      sourceType: "builtin",
      sourceFile: null,
    },
    builtinRows,
    true,
  );
  log(`created dataset #${builtin.id} "${builtin.name}" with ${builtinRows.length} frequency rows (active)`);
}

async function seedDonorRegistry(): Promise<void> {
  if (!fs.existsSync(SEED_DONOR_FILE)) {
    log(`donor seed file not found at ${SEED_DONOR_FILE} — the built-in table stays active`);
    return;
  }
  const parsed = parseWorkbook(fs.readFileSync(SEED_DONOR_FILE), path.basename(SEED_DONOR_FILE));
  if (parsed.kind !== "donor_typings") throw new Error("Seed donor file was not recognised as donor typings");
  for (const w of parsed.warnings) log(`warning: ${w}`);

  // Only take over as the active dataset if nobody has chosen anything but the built-in table yet.
  const active = await storage.getActiveDataset();
  const activate = !active || active.sourceType === "builtin";

  const { batch, dataset, summary } = await db.transaction(async (tx) => {
    const batch = await storage.insertDonorBatch(
      "HLA Data.xlsx (donor registry)",
      "Initial donor registry typings loaded at first start-up.",
      parsed.donors,
      tx,
    );
    const derived = await deriveDatasetFromDonors({ activate, tx });
    return { batch, ...derived };
  });
  log(`imported donor batch #${batch.id} with ${batch.donorCount} donors`);
  log(
    `created dataset #${dataset.id} "${dataset.name}" from ${summary.includedDonors} donors ` +
      `(${summary.unmappedDonors} unmapped)${activate ? " — now active" : ""}`,
  );
}
