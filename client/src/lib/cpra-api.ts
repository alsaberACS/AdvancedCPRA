// Typed helpers for the CPRA database API (datasets, donors, records, uploads, exports).
import type { FrequencyTable } from "@shared/cpra";
import type { CpraRecord, CpraRecordEstimate, DonorBatch, FrequencyDataset } from "@shared/schema";

export type { FrequencyDataset, CpraRecord, CpraRecordEstimate, DonorBatch };

export interface DatasetSummary extends FrequencyDataset {
  frequencyRows: number;
  groupsCovered: string[];
  lociCovered: string[];
}

export interface ActiveFrequencies {
  dataset: FrequencyDataset | null;
  frequencies: FrequencyTable | null;
}

export interface NationalityMappingRow {
  nationality: string;
  populationGroup: string | null;
  donorCount: number;
}

export interface DonorSummary {
  totalDonors: number;
  batches: DonorBatch[];
  typedPerLocus: { locus: string; donors: number }[];
  nationalities: NationalityMappingRow[];
}

export interface DerivationSummary {
  includedDonors: number;
  unmappedDonors: number;
  donorsPerGroup: Record<string, number>;
  unmappedNationalities: { nationality: string; count: number }[];
  lociCovered: string[];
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

export interface RecordWithEstimates extends CpraRecord {
  estimates: CpraRecordEstimate[];
}

export interface SaveRecordPayload {
  datasetId: number;
  reference: string;
  patientGroup?: string | null;
  notes?: string | null;
  unacceptableAntigens: Record<string, string[]>;
  ethnicWeights: Record<string, number>;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: "include", ...init });
  } catch (err) {
    throw new Error(`Could not reach the server (${(err as Error).message}).`);
  }
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.message) message = body.message;
    } catch {
      // non-JSON error body — keep the status text
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: body === undefined ? {} : { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

// Datasets -------------------------------------------------------------------

export const fetchActiveFrequencies = () => request<ActiveFrequencies>("/api/frequencies/active");

export const fetchDatasets = () => request<{ datasets: DatasetSummary[]; activeId: number | null }>("/api/datasets");

export const activateDataset = (id: number) => request<{ dataset: FrequencyDataset }>(`/api/datasets/${id}/activate`, json("POST"));

export const deleteDataset = (id: number) => request<{ success: true }>(`/api/datasets/${id}`, json("DELETE"));

export const deriveDataset = (activate: boolean) =>
  request<{ dataset: FrequencyDataset; summary: DerivationSummary }>("/api/datasets/derive", json("POST", { activate }));

// Donors & mapping -----------------------------------------------------------

export const fetchDonorSummary = () => request<DonorSummary>("/api/donors/summary");

export const saveNationalityMappings = (mappings: { nationality: string; populationGroup: string }[]) =>
  request<{ mappings: NationalityMappingRow[] }>("/api/nationality-mappings", json("PUT", { mappings }));

export const deleteDonorBatch = (id: number) => request<{ success: true }>(`/api/donors/batches/${id}`, json("DELETE"));

// Uploads --------------------------------------------------------------------

export async function uploadSpreadsheet(file: File, options: { activate: boolean; notes?: string }): Promise<UploadResult> {
  const params = new URLSearchParams({ filename: file.name, activate: String(options.activate) });
  if (options.notes) params.set("notes", options.notes);
  return request<UploadResult>(`/api/uploads?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
}

// Records --------------------------------------------------------------------

export const fetchRecords = (limit = 500) => request<{ records: RecordWithEstimates[]; total: number }>(`/api/records?limit=${limit}`);

export const saveRecord = (payload: SaveRecordPayload) => request<{ record: RecordWithEstimates }>("/api/records", json("POST", payload));

export const deleteRecord = (id: number) => request<{ success: true }>(`/api/records/${id}`, json("DELETE"));

// Exports (plain links — the browser downloads the file) ---------------------

export const exportUrls = {
  recordsCsv: "/api/export/records.csv",
  recordsXlsx: "/api/export/records.xlsx",
  recordsJson: "/api/export/records.json",
  frequenciesCsv: (datasetId?: number) => `/api/export/frequencies.csv${datasetId ? `?dataset=${datasetId}` : ""}`,
  frequenciesXlsx: (datasetId?: number) => `/api/export/frequencies.xlsx${datasetId ? `?dataset=${datasetId}` : ""}`,
  donorsCsv: "/api/export/donors.csv",
  donorsXlsx: "/api/export/donors.xlsx",
  workbook: "/api/export/workbook.xlsx",
  backup: "/api/export/backup.json",
};
