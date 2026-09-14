# Kuwait CPRA Calculator

Calculated Panel Reactive Antibody (CPRA) calculator for the Kuwait transplant program, with a
PostgreSQL database that stores saved estimates, the donor HLA registry and the allele-frequency
datasets the calculator runs on.

## Layout

- `client/` — React + Vite front end (wouter routing, shadcn/ui, Tailwind).
  - `/` landing page (`client/src/pages/Landing.tsx`), `/calculator` (and `/project7`) the calculator
    (`client/src/pages/Project7.tsx`). Both routes are lazy-loaded.
  - `client/src/components/cpra/` — database UI: `SaveRecordForm`, `RecordsPanel` (saved records +
    downloads), `ReferenceDataPanel` (datasets, uploads, donor registry, nationality mapping).
  - `client/src/lib/cpra-api.ts` — typed fetch helpers for the API below.
- `shared/` — code used by both sides.
  - `cpra.ts` — `calculateHardyWeinbergCPRA(unacceptable, weights, frequencyTable)`. The method is
    identical to github.com/alsaberACS/CPRA; only the frequency table became a parameter.
  - `builtin-frequencies.ts` — the original hard-coded table (seeded as dataset #1).
  - `hla.ts` — population groups, calculator loci, antigen normalisation, default nationality mapping.
  - `schema.ts` — Drizzle schema + zod request schemas.
- `server/` — Express API (`routes.ts`), Drizzle data layer (`storage.ts`), spreadsheet parsing and
  frequency derivation (`hla-import.ts`), dataset creation (`datasets.ts`), exports (`exports.ts`),
  start-up seed (`seed.ts`, data file in `server/seed-data/hla-donor-typings.xlsx`).

## Data model (PostgreSQL, `shared/schema.ts`)

- `population_groups` — Kuwaiti, Other Arab, South Asian, Southeast Asian, Other.
- `nationality_mappings` — raw nationality code → population group (editable in the UI).
- `frequency_datasets` / `allele_frequencies` — versioned frequency tables; exactly one dataset is
  active and drives the calculator. Source types: `builtin`, `donor_typings`, `frequency_table`.
- `donor_batches` / `donors` / `donor_alleles` — the donor registry (one row per uploaded file).
- `cpra_records` / `cpra_record_estimates` — saved estimates with inputs, weights, per-group CPRA,
  per-locus probabilities and the dataset used.

## How frequencies are derived from donors

Frequency = allele count ÷ typed alleles per group and locus (2 per typed donor). Allele-level
typings (e.g. `02:01`) are also counted into their 2-digit family. DR51/52/53 are presence counts of
DRB5/DRB3/DRB4 over 2 × DRB1-typed donors. Donors with an unmapped nationality are excluded and
reported. A new dataset snapshot is created from **all** stored donors after every donor upload or
"Recompute"; old snapshots are kept so records stay traceable.

Because the registry is typed at two-digit resolution, four-digit selections (e.g. `A 02:01`)
contribute 0 with a donor-derived dataset. The UI lists such "uncovered" antigens after each calculation
and stores them with the record. The method itself is deliberately unchanged.

## API (all JSON unless noted)

- `GET /api/frequencies/active`, `GET /api/datasets`, `GET /api/datasets/:id/frequencies`,
  `POST /api/datasets/:id/activate`, `DELETE /api/datasets/:id` (not the active one),
  `POST /api/datasets/derive {activate}`
- `GET /api/donors/summary`, `DELETE /api/donors/batches/:id`
- `GET|PUT /api/nationality-mappings`
- `POST /api/uploads?filename=&activate=&notes=` — raw file body (xlsx/xls/csv). Layout is detected
  automatically: donor typings (two columns per locus + nationality column) or a frequency table
  (`population_group, locus, antigen, frequency` as proportions).
- `GET /api/records`, `POST /api/records` (server recomputes with the active dataset), `DELETE /api/records/:id`
- Exports: `/api/export/records.(csv|xlsx|json)`, `/api/export/frequencies.(csv|xlsx)?dataset=`,
  `/api/export/donors.(csv|xlsx)`, `/api/export/workbook.xlsx` (everything), `/api/export/backup.json`.
- No authentication (chosen by the owner for now).

## Running

- Dev: workflow "Start application" → `npm run dev` (Express + Vite middleware on port 5000).
- Schema: `npm run db:push` (drizzle-kit). Production schema is applied by the Publish flow.
- Seed: runs automatically at start-up when the database has no datasets (advisory-locked so
  autoscale instances do not double-seed): built-in table (dataset #1) → donor registry file →
  derived dataset (#2, active).
- Prod: `npm run build` → `npm run start` (autoscale deployment). The seed file path is resolved from
  the working directory, so the deployment must run from the repo root (default).
- The "HLA Data" and "Patient Results" tabs still show synthetic demo data (unchanged).
