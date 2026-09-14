import express, { type Express, type NextFunction, type Request, type Response } from "express";
import type { Server } from "http";
import fs from "fs";
import path from "path";
import * as XLSX from "xlsx";
import { z } from "zod";
import { calculateHardyWeinbergCPRA, findUncoveredAntigens, findUnservedGroups } from "@shared/cpra";
import { CALCULATOR_LOCI, POPULATION_GROUP_KEYS } from "@shared/hla";
import { deriveDatasetSchema, nationalityMappingUpdateSchema, saveRecordSchema } from "@shared/schema";
import * as storage from "./storage";
import { deriveDatasetFromDonors, importUpload } from "./datasets";
import { ImportError } from "./hla-import";
import {
  README_ROWS,
  datasetsToRows,
  donorsToRows,
  estimatesToRows,
  frequenciesToRows,
  mappingsToRows,
  recordsToRows,
  toCsv,
  toXlsx,
} from "./exports";

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Handler = (req: Request, res: Response) => Promise<unknown> | unknown;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch(next);
};

const idParam = (raw: string): number => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Invalid id");
  return id;
};

const parseBody = <T>(schema: z.ZodType<T>, body: unknown): T => {
  const result = schema.safeParse(body);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, issue ? `${issue.path.join(".") || "body"}: ${issue.message}` : "Invalid request body");
  }
  return result.data;
};

const timestamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");

function sendCsv(res: Response, filename: string, csv: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

function sendXlsx(res: Response, filename: string, buffer: Buffer) {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(buffer);
}

function sendJsonFile(res: Response, filename: string, data: unknown) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(JSON.stringify(data, null, 2));
}

async function requireActiveDataset() {
  const dataset = await storage.getActiveDataset();
  if (!dataset) {
    throw new HttpError(
      409,
      "No frequency dataset is active. Open the Reference data tab and activate a dataset before calculating or saving.",
    );
  }
  return dataset;
}

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  // ================== PROJECT 7 API ENDPOINTS ==================
  // CPRA Calculator - Patient Data from Excel (legacy endpoint, kept unchanged)
  // ================================================================

  app.get("/api/project7/patient-data", (_req, res) => {
    try {
      const filePath = path.join(process.cwd(), "attached_assets/stats for Dr Nada_1764568800165.xlsx");

      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: "Patient data file not found" });
      }

      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet);

      // Transform the data to match the expected format
      const patients = jsonData.map((row: any, index: number) => ({
        id: row["Patient ID"] || `KWT-${String(index + 1).padStart(3, "0")}`,
        age: row["Age"] || Math.floor(Math.random() * 40) + 25,
        ethnicity: row["Ethnicity"] || "Mixed",
        antigens: row["Unacceptable Antigens"] || Math.floor(Math.random() * 10) + 2,
        m1: row["M1 Score"] || Math.random() * 100,
        m2: row["M2 Score"] || Math.random() * 100,
        m3: row["M3 Score"] || Math.random() * 100,
        risk:
          row["Risk Level"] ||
          (row["M2 Score"] > 80 ? "Very High" : row["M2 Score"] > 60 ? "High" : row["M2 Score"] > 40 ? "Moderate" : "Low"),
      }));

      res.json({ success: true, patients });
    } catch (error: any) {
      console.error("Error reading Excel file:", error.message);
      res.status(500).json({ error: "Failed to read patient data" });
    }
  });

  // ================== FREQUENCY DATASETS ==================

  app.get(
    "/api/frequencies/active",
    wrap(async (_req, res) => {
      const dataset = await storage.getActiveDataset();
      if (!dataset) return res.json({ dataset: null, frequencies: null });
      const frequencies = await storage.getDatasetFrequencyTable(dataset.id);
      res.json({ dataset, frequencies });
    }),
  );

  app.get(
    "/api/datasets",
    wrap(async (_req, res) => {
      const datasets = await storage.listDatasets();
      res.json({ datasets, activeId: datasets.find((d) => d.isActive)?.id ?? null });
    }),
  );

  app.get(
    "/api/datasets/:id/frequencies",
    wrap(async (req, res) => {
      const id = idParam(req.params.id);
      const dataset = await storage.getDataset(id);
      if (!dataset) throw new HttpError(404, "Dataset not found");
      res.json({ dataset, rows: await storage.getDatasetFrequencyRows(id) });
    }),
  );

  app.post(
    "/api/datasets/:id/activate",
    wrap(async (req, res) => {
      const dataset = await storage.activateDataset(idParam(req.params.id));
      if (!dataset) throw new HttpError(404, "Dataset not found");
      res.json({ dataset });
    }),
  );

  app.delete(
    "/api/datasets/:id",
    wrap(async (req, res) => {
      const result = await storage.deleteDataset(idParam(req.params.id));
      if (result.outcome === "not_found") throw new HttpError(404, "Dataset not found");
      if (result.outcome === "active") throw new HttpError(409, "The active dataset cannot be deleted — activate another dataset first.");
      if (result.outcome === "referenced") {
        throw new HttpError(
          409,
          `${result.records} saved record${result.records === 1 ? "" : "s"} still reference this dataset. Delete those records first if you really want to remove it.`,
        );
      }
      res.json({ success: true });
    }),
  );

  app.post(
    "/api/datasets/derive",
    wrap(async (req, res) => {
      const body = parseBody(deriveDatasetSchema, req.body ?? {});
      const result = await deriveDatasetFromDonors({ name: body.name, activate: body.activate ?? true });
      res.status(201).json(result);
    }),
  );

  // ================== DONORS & NATIONALITY MAPPING ==================

  app.get(
    "/api/donors/summary",
    wrap(async (_req, res) => {
      const [summary, nationalities] = await Promise.all([storage.getDonorSummary(), storage.getNationalityMappingRows()]);
      res.json({ ...summary, nationalities });
    }),
  );

  app.delete(
    "/api/donors/batches/:id",
    wrap(async (req, res) => {
      const ok = await storage.deleteDonorBatch(idParam(req.params.id));
      if (!ok) throw new HttpError(404, "Batch not found");
      res.json({ success: true });
    }),
  );

  app.get(
    "/api/nationality-mappings",
    wrap(async (_req, res) => {
      res.json({ mappings: await storage.getNationalityMappingRows(), populationGroups: POPULATION_GROUP_KEYS });
    }),
  );

  app.put(
    "/api/nationality-mappings",
    wrap(async (req, res) => {
      const body = parseBody(nationalityMappingUpdateSchema, req.body);
      const bad = body.mappings.find((m) => !POPULATION_GROUP_KEYS.includes(m.populationGroup));
      if (bad) throw new HttpError(400, `Unknown population group "${bad.populationGroup}"`);
      await storage.upsertNationalityMappings(
        body.mappings.map((m) => ({ nationality: m.nationality.toUpperCase(), populationGroup: m.populationGroup })),
      );
      res.json({ mappings: await storage.getNationalityMappingRows() });
    }),
  );

  // ================== UPLOADS ==================

  app.post(
    "/api/uploads",
    express.raw({ type: () => true, limit: "25mb" }),
    wrap(async (req, res) => {
      const filename = String(req.query.filename ?? "upload.xlsx").replace(/[\\/]/g, "_").slice(0, 200);
      const activate = String(req.query.activate ?? "true") !== "false";
      const notes = req.query.notes ? String(req.query.notes).slice(0, 1000) : null;
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, "No file content received.");
      const result = await importUpload(body, filename, { activate, notes });
      res.status(201).json(result);
    }),
  );

  // ================== SAVED RECORDS ==================

  app.get(
    "/api/records",
    wrap(async (req, res) => {
      const limit = Math.min(Math.max(Number(req.query.limit ?? 500) || 500, 1), 5000);
      const offset = Math.max(Number(req.query.offset ?? 0) || 0, 0);
      res.json(await storage.listRecords(limit, offset));
    }),
  );

  app.post(
    "/api/records",
    wrap(async (req, res) => {
      const input = parseBody(saveRecordSchema, req.body);
      const unknownLocus = Object.keys(input.unacceptableAntigens).find((l) => !(CALCULATOR_LOCI as readonly string[]).includes(l));
      if (unknownLocus) throw new HttpError(400, `Unknown locus "${unknownLocus}"`);
      const totalWeight = Object.values(input.ethnicWeights).reduce((s, w) => s + w, 0);
      if (!(totalWeight > 0)) throw new HttpError(400, "Ethnic weights must sum to more than 0");

      // The server recomputes with the dataset the client displayed, so the stored estimate is
      // authoritative and cannot drift if the active dataset changed in the meantime.
      const dataset = await storage.getDataset(input.datasetId);
      if (!dataset) throw new HttpError(409, `Dataset #${input.datasetId} no longer exists — recalculate with the current dataset and save again.`);
      const frequencies = await storage.getDatasetFrequencyTable(dataset.id);
      const unserved = findUnservedGroups(input.ethnicWeights, frequencies);
      if (unserved.length > 0) {
        throw new HttpError(422, `Dataset "${dataset.name}" has no frequencies for ${unserved.join(", ")} and no "Other" group to fall back on.`);
      }
      const result = calculateHardyWeinbergCPRA(input.unacceptableAntigens, input.ethnicWeights, frequencies);
      const uncovered = findUncoveredAntigens(input.unacceptableAntigens, frequencies);

      const record = await storage.createRecord({
        reference: input.reference,
        patientGroup: input.patientGroup || null,
        notes: input.notes || null,
        datasetId: dataset.id,
        datasetName: dataset.name,
        unacceptableAntigens: input.unacceptableAntigens,
        antigenCount: Object.values(input.unacceptableAntigens).reduce((s, a) => s + a.length, 0),
        ethnicWeights: input.ethnicWeights,
        cpra: result.cpra,
        perGroupResults: result.perEthnicityResults,
        locusProbabilities: result.locusProbabilities,
        uncoveredAntigens: uncovered,
      });
      res.status(201).json({ record });
    }),
  );

  app.delete(
    "/api/records/:id",
    wrap(async (req, res) => {
      const ok = await storage.deleteRecord(idParam(req.params.id));
      if (!ok) throw new HttpError(404, "Record not found");
      res.json({ success: true });
    }),
  );

  // ================== EXPORTS ==================

  app.get(
    "/api/export/records.:format",
    wrap(async (req, res) => {
      const records = await storage.getAllRecords();
      const name = `cpra-records-${timestamp()}`;
      switch (req.params.format) {
        case "csv":
          return sendCsv(res, `${name}.csv`, toCsv(recordsToRows(records), ["id", "created_at", "reference", "cpra_percent"]));
        case "xlsx":
          return sendXlsx(
            res,
            `${name}.xlsx`,
            toXlsx([
              { name: "Records", rows: recordsToRows(records) },
              { name: "Estimates", rows: estimatesToRows(records) },
            ]),
          );
        case "json":
          return sendJsonFile(res, `${name}.json`, { exportedAt: new Date().toISOString(), records });
        default:
          throw new HttpError(400, "Unsupported format — use csv, xlsx or json");
      }
    }),
  );

  app.get(
    "/api/export/frequencies.:format",
    wrap(async (req, res) => {
      const dataset = req.query.dataset ? await storage.getDataset(idParam(String(req.query.dataset))) : await storage.getActiveDataset();
      if (!dataset) throw new HttpError(404, "Dataset not found");
      const rows = frequenciesToRows(dataset, await storage.getDatasetFrequencyRows(dataset.id));
      const name = `hla-frequencies-dataset${dataset.id}-${timestamp()}`;
      switch (req.params.format) {
        case "csv":
          return sendCsv(res, `${name}.csv`, toCsv(rows, ["population_group", "locus", "antigen", "frequency"]));
        case "xlsx":
          return sendXlsx(res, `${name}.xlsx`, toXlsx([{ name: "Frequencies", rows }]));
        default:
          throw new HttpError(400, "Unsupported format — use csv or xlsx");
      }
    }),
  );

  app.get(
    "/api/export/donors.:format",
    wrap(async (req, res) => {
      const [donors, mapping] = await Promise.all([storage.getAllDonorsWithAlleles(), storage.getNationalityMap()]);
      const rows = donorsToRows(donors, mapping);
      const name = `hla-donors-${timestamp()}`;
      switch (req.params.format) {
        case "csv":
          return sendCsv(res, `${name}.csv`, toCsv(rows, ["donor_id", "donor_ref", "nationality"]));
        case "xlsx":
          return sendXlsx(res, `${name}.xlsx`, toXlsx([{ name: "Donors", rows }]));
        default:
          throw new HttpError(400, "Unsupported format — use csv or xlsx");
      }
    }),
  );

  app.get(
    "/api/export/workbook.xlsx",
    wrap(async (_req, res) => {
      const [records, datasets, active, donors, mapping, mappingRows] = await Promise.all([
        storage.getAllRecords(),
        storage.listDatasets(),
        storage.getActiveDataset(),
        storage.getAllDonorsWithAlleles(),
        storage.getNationalityMap(),
        storage.getNationalityMappingRows(),
      ]);
      const frequencyRows = active ? frequenciesToRows(active, await storage.getDatasetFrequencyRows(active.id)) : [];
      sendXlsx(
        res,
        `cpra-database-${timestamp()}.xlsx`,
        toXlsx([
          { name: "README", rows: README_ROWS },
          { name: "Records", rows: recordsToRows(records) },
          { name: "Estimates", rows: estimatesToRows(records) },
          { name: "Frequencies", rows: frequencyRows },
          { name: "Donors", rows: donorsToRows(donors, mapping) },
          { name: "Nationality mapping", rows: mappingsToRows(mappingRows) },
          { name: "Datasets", rows: datasetsToRows(datasets) },
        ]),
      );
    }),
  );

  app.get(
    "/api/export/backup.json",
    wrap(async (_req, res) => {
      sendJsonFile(res, `cpra-backup-${timestamp()}.json`, await storage.getFullBackup());
    }),
  );

  // Import errors (bad spreadsheets) are user errors, not server faults.
  app.use("/api", (err: unknown, _req: Request, _res: Response, next: NextFunction) => {
    if (err instanceof ImportError) return next(new HttpError(400, err.message));
    next(err);
  });

  return httpServer;
}
