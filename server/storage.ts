import { asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db, type Tx } from "./db";

/** Anything that can run queries: the pool-backed db or a transaction. */
type Executor = typeof db | Tx;

// Serialises every "which dataset is active" change; pairs with the partial unique index on is_active.
const ACTIVE_DATASET_LOCK_KEY = 727_002;
const lockActiveDataset = (t: Tx) => t.execute(sql`SELECT pg_advisory_xact_lock(${ACTIVE_DATASET_LOCK_KEY})`);
import {
  alleleFrequencies,
  cpraRecordEstimates,
  cpraRecords,
  donorAlleles,
  donorBatches,
  donors,
  frequencyDatasets,
  nationalityMappings,
  populationGroups,
  type CpraRecord,
  type CpraRecordEstimate,
  type DatasetSourceType,
  type FrequencyDataset,
  type PerGroupResult,
} from "@shared/schema";
import type { FrequencyTable } from "@shared/cpra";
import type { ParsedDonor } from "./hla-import";

const CHUNK = 1000;

function chunked<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// ---------------------------------------------------------------------------
// Population groups & nationality mappings
// ---------------------------------------------------------------------------

export async function listPopulationGroups() {
  return db.select().from(populationGroups).orderBy(asc(populationGroups.displayOrder));
}

export async function ensurePopulationGroups(groups: { key: string; description: string }[]) {
  await db
    .insert(populationGroups)
    .values(groups.map((g, i) => ({ key: g.key, displayOrder: i, description: g.description })))
    .onConflictDoNothing();
}

export interface NationalityMappingRow {
  nationality: string;
  populationGroup: string | null;
  donorCount: number;
}

/** Every nationality seen in the donor table plus every explicit mapping, with donor counts. */
export async function getNationalityMappingRows(): Promise<NationalityMappingRow[]> {
  const mappings = await db.select().from(nationalityMappings);
  const counts = await db
    .select({ nationality: donors.nationality, n: count() })
    .from(donors)
    .groupBy(donors.nationality);
  const byNat = new Map<string, NationalityMappingRow>();
  for (const m of mappings) byNat.set(m.nationality, { nationality: m.nationality, populationGroup: m.populationGroup, donorCount: 0 });
  for (const c of counts) {
    const key = c.nationality ?? "";
    const existing = byNat.get(key);
    if (existing) existing.donorCount = Number(c.n);
    else byNat.set(key, { nationality: key, populationGroup: null, donorCount: Number(c.n) });
  }
  return Array.from(byNat.values()).sort((a, b) => b.donorCount - a.donorCount || a.nationality.localeCompare(b.nationality));
}

export async function getNationalityMap(executor: Executor = db): Promise<Map<string, string>> {
  const rows = await executor.select().from(nationalityMappings);
  return new Map(rows.map((r) => [r.nationality, r.populationGroup]));
}

export async function upsertNationalityMappings(entries: { nationality: string; populationGroup: string }[]) {
  if (entries.length === 0) return;
  await db
    .insert(nationalityMappings)
    .values(entries.map((e) => ({ nationality: e.nationality, populationGroup: e.populationGroup })))
    .onConflictDoUpdate({
      target: nationalityMappings.nationality,
      set: { populationGroup: sql`excluded.population_group`, updatedAt: sql`now()` },
    });
}

// ---------------------------------------------------------------------------
// Frequency datasets
// ---------------------------------------------------------------------------

export interface DatasetSummary extends FrequencyDataset {
  frequencyRows: number;
  groupsCovered: string[];
  lociCovered: string[];
}

export async function listDatasets(): Promise<DatasetSummary[]> {
  const sets = await db.select().from(frequencyDatasets).orderBy(desc(frequencyDatasets.id));
  if (sets.length === 0) return [];
  const stats = await db
    .select({
      datasetId: alleleFrequencies.datasetId,
      populationGroup: alleleFrequencies.populationGroup,
      locus: alleleFrequencies.locus,
      n: count(),
    })
    .from(alleleFrequencies)
    .groupBy(alleleFrequencies.datasetId, alleleFrequencies.populationGroup, alleleFrequencies.locus);
  return sets.map((s) => {
    const mine = stats.filter((x) => x.datasetId === s.id);
    return {
      ...s,
      frequencyRows: mine.reduce((sum, x) => sum + Number(x.n), 0),
      groupsCovered: Array.from(new Set(mine.map((x) => x.populationGroup))),
      lociCovered: Array.from(new Set(mine.map((x) => x.locus))),
    };
  });
}

export async function countDatasets(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(frequencyDatasets);
  return Number(row?.n ?? 0);
}

export async function getDataset(id: number): Promise<FrequencyDataset | undefined> {
  const [row] = await db.select().from(frequencyDatasets).where(eq(frequencyDatasets.id, id));
  return row;
}

export async function getActiveDataset(): Promise<FrequencyDataset | undefined> {
  const [row] = await db.select().from(frequencyDatasets).where(eq(frequencyDatasets.isActive, true)).limit(1);
  return row;
}

export async function getDatasetFrequencyRows(datasetId: number) {
  return db
    .select()
    .from(alleleFrequencies)
    .where(eq(alleleFrequencies.datasetId, datasetId))
    .orderBy(asc(alleleFrequencies.populationGroup), asc(alleleFrequencies.locus), asc(alleleFrequencies.antigen));
}

/** Nested { group: { locus: { antigen: frequency } } } table as used by the calculation. */
export async function getDatasetFrequencyTable(datasetId: number): Promise<FrequencyTable> {
  const rows = await db
    .select({
      populationGroup: alleleFrequencies.populationGroup,
      locus: alleleFrequencies.locus,
      antigen: alleleFrequencies.antigen,
      frequency: alleleFrequencies.frequency,
    })
    .from(alleleFrequencies)
    .where(eq(alleleFrequencies.datasetId, datasetId));
  const table: FrequencyTable = {};
  for (const r of rows) {
    ((table[r.populationGroup] ??= {})[r.locus] ??= {})[r.antigen] = r.frequency;
  }
  return table;
}

export interface NewDataset {
  name: string;
  description?: string | null;
  sourceType: DatasetSourceType;
  sourceFile?: string | null;
  donorCount?: number | null;
  unmappedDonorCount?: number | null;
  derivedFromBatchIds?: number[] | null;
}

export interface NewFrequencyRow {
  populationGroup: string;
  locus: string;
  antigen: string;
  frequency: number;
  alleleCount?: number | null;
  totalAlleles?: number | null;
}

export async function createDataset(data: NewDataset, rows: NewFrequencyRow[], activate: boolean, tx?: Tx) {
  const run = async (t: Tx) => {
    if (activate) {
      await lockActiveDataset(t);
      await t.update(frequencyDatasets).set({ isActive: false });
    }
    const [dataset] = await t
      .insert(frequencyDatasets)
      .values({ ...data, isActive: activate })
      .returning();
    for (const part of chunked(rows)) {
      await t.insert(alleleFrequencies).values(
        part.map((r) => ({
          datasetId: dataset.id,
          populationGroup: r.populationGroup,
          locus: r.locus,
          antigen: r.antigen,
          frequency: r.frequency,
          alleleCount: r.alleleCount ?? null,
          totalAlleles: r.totalAlleles ?? null,
        })),
      );
    }
    return dataset;
  };
  return tx ? run(tx) : db.transaction(run);
}

export type DeleteDatasetOutcome =
  | { outcome: "deleted" }
  | { outcome: "not_found" }
  | { outcome: "active" }
  | { outcome: "referenced"; records: number };

/** Deletes a dataset — never the active one, and never one that saved records still point to. */
export async function deleteDataset(id: number): Promise<DeleteDatasetOutcome> {
  return db.transaction(async (tx) => {
    await lockActiveDataset(tx);
    const [existing] = await tx.select().from(frequencyDatasets).where(eq(frequencyDatasets.id, id));
    if (!existing) return { outcome: "not_found" };
    if (existing.isActive) return { outcome: "active" };
    const [ref] = await tx.select({ n: count() }).from(cpraRecords).where(eq(cpraRecords.datasetId, id));
    const records = Number(ref?.n ?? 0);
    if (records > 0) return { outcome: "referenced", records };
    await tx.delete(frequencyDatasets).where(eq(frequencyDatasets.id, id));
    return { outcome: "deleted" };
  });
}

export async function activateDataset(id: number): Promise<FrequencyDataset | undefined> {
  return db.transaction(async (tx) => {
    await lockActiveDataset(tx);
    const [existing] = await tx.select().from(frequencyDatasets).where(eq(frequencyDatasets.id, id));
    if (!existing) return undefined;
    await tx.update(frequencyDatasets).set({ isActive: false });
    const [updated] = await tx.update(frequencyDatasets).set({ isActive: true }).where(eq(frequencyDatasets.id, id)).returning();
    return updated;
  });
}

// ---------------------------------------------------------------------------
// Donors
// ---------------------------------------------------------------------------

export async function insertDonorBatch(sourceFile: string, notes: string | null, parsed: ParsedDonor[], tx?: Tx) {
  const run = async (t: Tx) => {
    const [batch] = await t.insert(donorBatches).values({ sourceFile, notes, donorCount: parsed.length }).returning();
    for (const part of chunked(parsed, 500)) {
      const inserted = await t
        .insert(donors)
        .values(part.map((d) => ({ batchId: batch.id, donorRef: d.donorRef, nationality: d.nationality })))
        .returning({ id: donors.id });
      const alleleRows = part.flatMap((d, i) =>
        d.alleles.map((a) => ({ donorId: inserted[i].id, locus: a.locus, position: a.position, antigen: a.antigen })),
      );
      for (const alleleChunk of chunked(alleleRows, 2000)) {
        await t.insert(donorAlleles).values(alleleChunk);
      }
    }
    return batch;
  };
  return tx ? run(tx) : db.transaction(run);
}

export async function listDonorBatches(executor: Executor = db) {
  return executor.select().from(donorBatches).orderBy(desc(donorBatches.id));
}

export async function countDonors(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(donors);
  return Number(row?.n ?? 0);
}

export async function countDatasetsOfType(sourceType: DatasetSourceType): Promise<number> {
  const [row] = await db.select({ n: count() }).from(frequencyDatasets).where(eq(frequencyDatasets.sourceType, sourceType));
  return Number(row?.n ?? 0);
}

export interface DonorWithAlleles {
  id: number;
  batchId: number;
  donorRef: string | null;
  nationality: string | null;
  alleles: { locus: string; position: number; antigen: string }[];
}

export async function getAllDonorsWithAlleles(executor: Executor = db): Promise<DonorWithAlleles[]> {
  const donorRows = await executor.select().from(donors).orderBy(asc(donors.id));
  const alleleRows = await executor
    .select({ donorId: donorAlleles.donorId, locus: donorAlleles.locus, position: donorAlleles.position, antigen: donorAlleles.antigen })
    .from(donorAlleles)
    .orderBy(asc(donorAlleles.donorId), asc(donorAlleles.locus), asc(donorAlleles.position));
  const byDonor = new Map<number, DonorWithAlleles>();
  for (const d of donorRows) byDonor.set(d.id, { ...d, alleles: [] });
  for (const a of alleleRows) byDonor.get(a.donorId)?.alleles.push({ locus: a.locus, position: a.position, antigen: a.antigen });
  return Array.from(byDonor.values());
}

export interface DonorSummary {
  totalDonors: number;
  batches: (typeof donorBatches.$inferSelect)[];
  typedPerLocus: { locus: string; donors: number }[];
}

export async function getDonorSummary(): Promise<DonorSummary> {
  const totalDonors = await countDonors();
  const batches = await listDonorBatches();
  const typed = await db
    .select({ locus: donorAlleles.locus, donors: sql<number>`count(distinct ${donorAlleles.donorId})` })
    .from(donorAlleles)
    .groupBy(donorAlleles.locus);
  return {
    totalDonors,
    batches,
    typedPerLocus: typed.map((t) => ({ locus: t.locus, donors: Number(t.donors) })),
  };
}

export async function deleteDonorBatch(id: number): Promise<boolean> {
  const deleted = await db.delete(donorBatches).where(eq(donorBatches.id, id)).returning({ id: donorBatches.id });
  return deleted.length > 0;
}

// ---------------------------------------------------------------------------
// CPRA records
// ---------------------------------------------------------------------------

export interface RecordWithEstimates extends CpraRecord {
  estimates: CpraRecordEstimate[];
}

export interface NewRecord {
  reference: string;
  patientGroup: string | null;
  notes: string | null;
  datasetId: number | null;
  datasetName: string;
  unacceptableAntigens: Record<string, string[]>;
  antigenCount: number;
  ethnicWeights: Record<string, number>;
  cpra: number;
  perGroupResults: Record<string, PerGroupResult>;
  locusProbabilities: Record<string, number>;
  uncoveredAntigens: string[];
}

export async function createRecord(data: NewRecord): Promise<RecordWithEstimates> {
  return db.transaction(async (tx) => {
    const [record] = await tx.insert(cpraRecords).values(data).returning();
    const estimateRows = Object.entries(data.perGroupResults).map(([populationGroup, r]) => ({
      recordId: record.id,
      populationGroup,
      weight: r.weight,
      cpra: r.cpra,
    }));
    const estimates = estimateRows.length > 0 ? await tx.insert(cpraRecordEstimates).values(estimateRows).returning() : [];
    return { ...record, estimates };
  });
}

export async function listRecords(limit = 500, offset = 0): Promise<{ records: RecordWithEstimates[]; total: number }> {
  const [{ n }] = await db.select({ n: count() }).from(cpraRecords);
  const rows = await db.select().from(cpraRecords).orderBy(desc(cpraRecords.createdAt), desc(cpraRecords.id)).limit(limit).offset(offset);
  const ids = rows.map((r) => r.id);
  const estimates = ids.length > 0 ? await db.select().from(cpraRecordEstimates).where(inArray(cpraRecordEstimates.recordId, ids)) : [];
  const byRecord = new Map<number, CpraRecordEstimate[]>();
  for (const e of estimates) (byRecord.get(e.recordId) ?? byRecord.set(e.recordId, []).get(e.recordId)!).push(e);
  return { records: rows.map((r) => ({ ...r, estimates: byRecord.get(r.id) ?? [] })), total: Number(n) };
}

export async function getAllRecords(): Promise<RecordWithEstimates[]> {
  const { records } = await listRecords(Number.MAX_SAFE_INTEGER, 0);
  return records;
}

export async function deleteRecord(id: number): Promise<boolean> {
  const deleted = await db.delete(cpraRecords).where(eq(cpraRecords.id, id)).returning({ id: cpraRecords.id });
  return deleted.length > 0;
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

export async function getFullBackup() {
  const [groups, mappings, datasets, frequencies, batches, donorRows, alleleRows, records, estimates] = await Promise.all([
    db.select().from(populationGroups).orderBy(asc(populationGroups.displayOrder)),
    db.select().from(nationalityMappings).orderBy(asc(nationalityMappings.nationality)),
    db.select().from(frequencyDatasets).orderBy(asc(frequencyDatasets.id)),
    db.select().from(alleleFrequencies).orderBy(asc(alleleFrequencies.id)),
    db.select().from(donorBatches).orderBy(asc(donorBatches.id)),
    db.select().from(donors).orderBy(asc(donors.id)),
    db.select().from(donorAlleles).orderBy(asc(donorAlleles.id)),
    db.select().from(cpraRecords).orderBy(asc(cpraRecords.id)),
    db.select().from(cpraRecordEstimates).orderBy(asc(cpraRecordEstimates.id)),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    populationGroups: groups,
    nationalityMappings: mappings,
    frequencyDatasets: datasets,
    alleleFrequencies: frequencies,
    donorBatches: batches,
    donors: donorRows,
    donorAlleles: alleleRows,
    cpraRecords: records,
    cpraRecordEstimates: estimates,
  };
}

