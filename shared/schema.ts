import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  varchar,
  serial,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Users (pre-existing table, kept for compatibility)
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

// ---------------------------------------------------------------------------
// Reference data: population groups and nationality mapping
// ---------------------------------------------------------------------------

/** The five ethnic groups the calculator weights (Kuwaiti, Other Arab, ...). */
export const populationGroups = pgTable("population_groups", {
  key: text("key").primaryKey(),
  displayOrder: integer("display_order").notNull(),
  description: text("description"),
});

/** Maps a nationality code found in donor files (e.g. "IND") to a population group. */
export const nationalityMappings = pgTable("nationality_mappings", {
  nationality: text("nationality").primaryKey(),
  populationGroup: text("population_group")
    .notNull()
    .references(() => populationGroups.key),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Frequency datasets (versioned snapshots of allele frequencies)
// ---------------------------------------------------------------------------

export const DATASET_SOURCE_TYPES = ["builtin", "donor_typings", "frequency_table"] as const;
export type DatasetSourceType = (typeof DATASET_SOURCE_TYPES)[number];

export const frequencyDatasets = pgTable(
  "frequency_datasets",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    sourceType: text("source_type").$type<DatasetSourceType>().notNull(),
    sourceFile: text("source_file"),
    isActive: boolean("is_active").notNull().default(false),
    /** Number of donors whose typings contributed (null for built-in / uploaded tables). */
    donorCount: integer("donor_count"),
    /** Donors that were excluded because their nationality was not mapped to a group. */
    unmappedDonorCount: integer("unmapped_donor_count"),
    /** Donor batch ids that contributed to a derived dataset. */
    derivedFromBatchIds: jsonb("derived_from_batch_ids").$type<number[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // At most one active dataset, enforced by the database itself.
    uniqueIndex("frequency_datasets_single_active_idx").on(t.isActive).where(sql`${t.isActive} = true`),
  ],
);

export const alleleFrequencies = pgTable(
  "allele_frequencies",
  {
    id: serial("id").primaryKey(),
    datasetId: integer("dataset_id")
      .notNull()
      .references(() => frequencyDatasets.id, { onDelete: "cascade" }),
    populationGroup: text("population_group")
      .notNull()
      .references(() => populationGroups.key),
    locus: text("locus").notNull(),
    antigen: text("antigen").notNull(),
    frequency: doublePrecision("frequency").notNull(),
    alleleCount: integer("allele_count"),
    totalAlleles: integer("total_alleles"),
  },
  (t) => [
    uniqueIndex("allele_frequencies_unique").on(t.datasetId, t.populationGroup, t.locus, t.antigen),
    index("allele_frequencies_dataset_idx").on(t.datasetId),
  ],
);

// ---------------------------------------------------------------------------
// Donor typings (raw data that frequency datasets are derived from)
// ---------------------------------------------------------------------------

export const donorBatches = pgTable("donor_batches", {
  id: serial("id").primaryKey(),
  sourceFile: text("source_file").notNull(),
  notes: text("notes"),
  donorCount: integer("donor_count").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const donors = pgTable(
  "donors",
  {
    id: serial("id").primaryKey(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => donorBatches.id, { onDelete: "cascade" }),
    /** Identifier from the source file (e.g. the "File" column), if any. */
    donorRef: text("donor_ref"),
    /** Nationality code exactly as written in the source file (trimmed, upper-cased). */
    nationality: text("nationality"),
  },
  (t) => [index("donors_batch_idx").on(t.batchId), index("donors_nationality_idx").on(t.nationality)],
);

export const donorAlleles = pgTable(
  "donor_alleles",
  {
    id: serial("id").primaryKey(),
    donorId: integer("donor_id")
      .notNull()
      .references(() => donors.id, { onDelete: "cascade" }),
    locus: text("locus").notNull(),
    /** 1 or 2 — which of the two typing columns the value came from. */
    position: integer("position").notNull(),
    /** Normalised antigen key, e.g. "02" or "02:01" (or "52" for DR52 presence). */
    antigen: text("antigen").notNull(),
  },
  (t) => [index("donor_alleles_donor_idx").on(t.donorId), index("donor_alleles_locus_idx").on(t.locus)],
);

// ---------------------------------------------------------------------------
// Saved CPRA records
// ---------------------------------------------------------------------------

export interface PerGroupResult {
  cpra: number;
  weight: number;
  locusProbabilities: Record<string, { pUnacc: number; pNo: number }>;
}

export const cpraRecords = pgTable(
  "cpra_records",
  {
    id: serial("id").primaryKey(),
    /** Free-text reference chosen by the user (patient code, study id, ...). */
    reference: text("reference").notNull(),
    patientGroup: text("patient_group"),
    notes: text("notes"),
    datasetId: integer("dataset_id").references(() => frequencyDatasets.id, { onDelete: "set null" }),
    /** Copied at save time so the record stays readable even if the dataset is removed. */
    datasetName: text("dataset_name").notNull(),
    unacceptableAntigens: jsonb("unacceptable_antigens").$type<Record<string, string[]>>().notNull(),
    antigenCount: integer("antigen_count").notNull(),
    ethnicWeights: jsonb("ethnic_weights").$type<Record<string, number>>().notNull(),
    cpra: doublePrecision("cpra").notNull(),
    perGroupResults: jsonb("per_group_results").$type<Record<string, PerGroupResult>>().notNull(),
    locusProbabilities: jsonb("locus_probabilities").$type<Record<string, number>>().notNull(),
    /** Selected antigens that had no frequency in the dataset (they contribute 0). */
    uncoveredAntigens: jsonb("uncovered_antigens").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cpra_records_created_idx").on(t.createdAt)],
);

/** One row per population group per record — convenient for SQL/Excel analysis. */
export const cpraRecordEstimates = pgTable(
  "cpra_record_estimates",
  {
    id: serial("id").primaryKey(),
    recordId: integer("record_id")
      .notNull()
      .references(() => cpraRecords.id, { onDelete: "cascade" }),
    populationGroup: text("population_group").notNull(),
    weight: doublePrecision("weight").notNull(),
    cpra: doublePrecision("cpra").notNull(),
  },
  (t) => [index("cpra_record_estimates_record_idx").on(t.recordId)],
);

// ---------------------------------------------------------------------------
// Types & validation schemas shared by server and client
// ---------------------------------------------------------------------------

export type PopulationGroup = typeof populationGroups.$inferSelect;
export type NationalityMapping = typeof nationalityMappings.$inferSelect;
export type FrequencyDataset = typeof frequencyDatasets.$inferSelect;
export type AlleleFrequency = typeof alleleFrequencies.$inferSelect;
export type DonorBatch = typeof donorBatches.$inferSelect;
export type Donor = typeof donors.$inferSelect;
export type DonorAllele = typeof donorAlleles.$inferSelect;
export type CpraRecord = typeof cpraRecords.$inferSelect;
export type CpraRecordEstimate = typeof cpraRecordEstimates.$inferSelect;

export const saveRecordSchema = z.object({
  /** The dataset the displayed estimate was computed with; the server recomputes with exactly this one. */
  datasetId: z.number().int().positive(),
  reference: z.string().trim().min(1, "Reference is required").max(200),
  patientGroup: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  unacceptableAntigens: z.record(z.string(), z.array(z.string().min(1)).min(1)),
  ethnicWeights: z.record(z.string(), z.number().min(0)),
});
export type SaveRecordInput = z.infer<typeof saveRecordSchema>;

export const nationalityMappingUpdateSchema = z.object({
  mappings: z
    .array(
      z.object({
        nationality: z.string().trim().min(1).max(100),
        populationGroup: z.string().trim().min(1),
      }),
    )
    .min(1),
});

export const deriveDatasetSchema = z.object({
  name: z.string().trim().max(200).optional(),
  activate: z.boolean().optional(),
});
