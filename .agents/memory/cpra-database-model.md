---
name: CPRA database & dataset model
description: Non-obvious decisions behind the frequency-dataset/donor-registry design, the 2-digit resolution caveat, dataset-bound saves, and quirks hit while building/testing it.
---

## Frequencies are versioned datasets, never edited in place
- One *active* dataset drives the calculator; uploads/recomputes always create a new snapshot from **all** stored donors. Saved records are bound to the dataset they were computed with (client sends the id, server recomputes with that exact dataset), and a dataset that records reference cannot be deleted.
- **Why:** the owner wants records reproducible later and wants to compare the built-in table with registry-derived values; recomputing with "whatever is active now" let a saved record differ from what was displayed.
- **How to apply:** new data sources become a new dataset + activation, never an UPDATE of frequencies. "Exactly one active" is enforced by a partial unique index plus an advisory lock — an `UPDATE … SET is_active = (id = X)` single statement violates the index mid-update; deactivate-all then activate-one.

## Do not "fix" 4-digit selections against the 2-digit registry
- The donor registry is 2-digit; UNOS-style 4-digit picks get frequency 0 with a donor-derived dataset. Decision: keep the method verbatim (matches the reference repo), show an "uncovered antigens" warning and store it on the record. A family fallback (02:01 → 02) was floated only as a future option.
- The built-in table has the opposite problem (4-digit keys), so 2-digit picks score 0 there. Both are by design.

## Frequency-table uploads must cover every group or include "Other"
- The method falls back to the 'Other' group for a missing group and throws if neither exists, so uploads are rejected unless all five groups or an 'Other' group are present; the UI/API also refuse to calculate with weighted groups a dataset cannot serve.

## DR51/52/53 derivation assumption
- Registry DRB3/4/5 columns are presence-only in the seed data; frequency = count ÷ (2 × DRB1-typed donors) per group. Allele-level values (DRB5*01:01, 5*01:01, 01:01) are also accepted and counted into presence. Revisit if the owner supplies haplotype-level data.

## Upload transport
- Uploads are a raw body (`POST /api/uploads?filename=`), no multer; the global json/urlencoded parsers are bypassed for that path because a default form content type consumed the stream and left an empty body.

## Seed
- Runs at every start under a Postgres advisory lock (autoscale starts several instances) and is step-wise retryable: built-in table if no datasets, donor registry if no donors *and* no donor-derived dataset exists (so deleting the registry on purpose does not resurrect it). The seed xlsx path is resolved from `process.cwd()`.
- Owner chose **no authentication** for now; production is an autoscale deployment (was a static one before the database existed).

## Headless UI testing quirks
- Radix `TabsTrigger` activates on `mousedown`, not `click`; cmdk items select on `click` after a `pointermove`. `tsconfig` has no `target`, so `for…of` over a `Map` fails type-checking (use `forEach`).
