// Builders for the downloadable exports (CSV / Excel / JSON).
import * as XLSX from "xlsx";
import { CALCULATOR_LOCI, POPULATION_GROUP_KEYS } from "@shared/hla";
import type { AlleleFrequency, FrequencyDataset } from "@shared/schema";
import type { DonorWithAlleles, NationalityMappingRow, RecordWithEstimates, DatasetSummary } from "./storage";
import { resolvePopulationGroup } from "./hla-import";

type Row = Record<string, string | number | null>;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export function recordsToRows(records: RecordWithEstimates[]): Row[] {
  return records.map((r) => {
    const row: Row = {
      id: r.id,
      created_at: r.createdAt.toISOString(),
      reference: r.reference,
      patient_group: r.patientGroup ?? "",
      notes: r.notes ?? "",
      dataset_id: r.datasetId,
      dataset: r.datasetName,
      cpra_percent: Number(r.cpra.toFixed(4)),
      antigen_count: r.antigenCount,
    };
    for (const locus of CALCULATOR_LOCI) row[`unacceptable_${locus}`] = (r.unacceptableAntigens[locus] ?? []).join("; ");
    for (const group of POPULATION_GROUP_KEYS) {
      const est = r.estimates.find((e) => e.populationGroup === group);
      const weight = r.ethnicWeights[group];
      row[`weight_${slug(group)}`] = weight ?? null;
      row[`cpra_${slug(group)}`] = est ? Number(est.cpra.toFixed(4)) : null;
    }
    for (const [locus, p] of Object.entries(r.locusProbabilities)) row[`p_locus_${locus}`] = Number(p.toFixed(6));
    row.uncovered_antigens = r.uncoveredAntigens.join("; ");
    return row;
  });
}

export function estimatesToRows(records: RecordWithEstimates[]): Row[] {
  return records.flatMap((r) =>
    r.estimates.map((e) => ({
      record_id: r.id,
      reference: r.reference,
      created_at: r.createdAt.toISOString(),
      population_group: e.populationGroup,
      normalized_weight: Number(e.weight.toFixed(6)),
      cpra_percent: Number(e.cpra.toFixed(4)),
    })),
  );
}

export function frequenciesToRows(dataset: FrequencyDataset, rows: AlleleFrequency[]): Row[] {
  return rows.map((f) => ({
    dataset_id: dataset.id,
    dataset: dataset.name,
    population_group: f.populationGroup,
    locus: f.locus,
    antigen: f.antigen,
    frequency: f.frequency,
    allele_count: f.alleleCount,
    total_alleles: f.totalAlleles,
  }));
}

export function donorsToRows(donors: DonorWithAlleles[], mapping: Map<string, string>): Row[] {
  return donors.map((d) => {
    const row: Row = {
      donor_id: d.id,
      batch_id: d.batchId,
      donor_ref: d.donorRef ?? "",
      nationality: d.nationality ?? "",
      population_group: resolvePopulationGroup(d.nationality, mapping) ?? "",
    };
    for (const locus of CALCULATOR_LOCI) {
      const mine = d.alleles.filter((a) => a.locus === locus);
      row[`${locus}_1`] = mine.find((a) => a.position === 1)?.antigen ?? "";
      row[`${locus}_2`] = mine.find((a) => a.position === 2)?.antigen ?? "";
    }
    return row;
  });
}

export function mappingsToRows(rows: NationalityMappingRow[]): Row[] {
  return rows.map((m) => ({ nationality: m.nationality, population_group: m.populationGroup ?? "", donors: m.donorCount }));
}

export function datasetsToRows(datasets: DatasetSummary[]): Row[] {
  return datasets.map((d) => ({
    id: d.id,
    name: d.name,
    source_type: d.sourceType,
    source_file: d.sourceFile ?? "",
    active: d.isActive ? "yes" : "no",
    donor_count: d.donorCount,
    unmapped_donor_count: d.unmappedDonorCount,
    frequency_rows: d.frequencyRows,
    groups: d.groupsCovered.join("; "),
    loci: d.lociCovered.join("; "),
    created_at: d.createdAt.toISOString(),
    description: d.description ?? "",
  }));
}

export function toCsv(rows: Row[], headerIfEmpty: string[] = []): string {
  const sheet = rows.length > 0 ? XLSX.utils.json_to_sheet(rows) : XLSX.utils.aoa_to_sheet([headerIfEmpty]);
  return "\uFEFF" + XLSX.utils.sheet_to_csv(sheet);
}

export function toXlsx(sheets: { name: string; rows: Row[] }[]): Buffer {
  const wb = XLSX.utils.book_new();
  for (const { name, rows } of sheets) {
    const sheet = rows.length > 0 ? XLSX.utils.json_to_sheet(rows) : XLSX.utils.aoa_to_sheet([["(no rows)"]]);
    XLSX.utils.book_append_sheet(wb, sheet, name.slice(0, 31));
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export const README_ROWS: Row[] = [
  { sheet: "Records", description: "One row per saved CPRA estimate: inputs (unacceptable antigens per locus, weights), overall CPRA % and per-group CPRA %." },
  { sheet: "Estimates", description: "Long format: one row per record per population group (normalised weight and CPRA %)." },
  { sheet: "Frequencies", description: "Allele frequencies of the ACTIVE dataset. frequency = allele_count / total_alleles (proportion, 0–1)." },
  { sheet: "Donors", description: "Stored donor typings, two columns per locus. DR51/DR52/DR53 hold 51/52/53 when the DRB5/DRB3/DRB4 gene is present." },
  { sheet: "Nationality mapping", description: "How nationality codes in donor files are assigned to the five population groups." },
  { sheet: "Datasets", description: "All frequency datasets (built-in table, donor-derived snapshots, uploaded tables) and which one is active." },
  { sheet: "Method", description: "CPRA = Σ_e w_e × (1 − Π_L (1 − Σ p_{e,L,u})²) — Hardy-Weinberg, loci independent, weights normalised to 1." },
];
