---
name: CPRA reference repo and calculation conventions
description: What github.com/alsaberACS/CPRA actually is, unit conventions inside calculateHardyWeinbergCPRA, and the frequency-table coverage gap for UNOS antigen options
---

# github.com/alsaberACS/CPRA is a snapshot of THIS project, not an independent reference

The repo (README "AdvancedCPRA", contains AdvancedCPRA2-main.zip) was uploaded on 2026-09-14 and its
`client/src/pages/Project7.tsx` is byte-identical to this project's commit `b13f8f7` (2026-04-18) —
i.e. the state right before the per-ethnicity percentage display fix. Its only other differences are
local/Windows config tweaks (localhost host, cross-env, no Replit vite plugins) that must NOT be copied
into this workspace.

**Why:** The user asked to make "all calculation and methods exactly the same" as that repo; a diff
proved the math was already identical and the only delta was a UI scaling bug fix. Verified by running
both versions of `calculateHardyWeinbergCPRA` on identical inputs (overall CPRA and locus probabilities
bit-identical).

**How to apply:** If the user cites that repo as the source of truth again, diff first — do not assume it
contains a different methodology. Clone to /tmp and `diff` Project7.tsx.

# Unit convention in calculateHardyWeinbergCPRA (kept identical to the repo)

- Overall return `cpra` and per-ethnicity `perEthnicityResults[eth].cpra` are BOTH in percent (0–100).
- The Per-Ethnicity Results panel must therefore render `result.cpra.toFixed(1)` with no extra `* 100`
  (the double-scaling was the cause of the "879.8%" complaint).
- The user explicitly wants the calculation function to stay verbatim as in the repo; put any fix on the
  display side, not inside the function.

# Frequency-table coverage gap (pre-existing, same in the repo)

The dropdowns list the full UNOS antigen option set, but the `alleleFrequencies` tables only have
entries for a small subset (e.g. ~12 of 57 A options for Kuwaiti; zero for BW, DR51, DR52, DR53). Any
selected option without a frequency silently contributes 0 to CPRA. This was reported to the user on
2026-09-14 but not changed because it would diverge from the reference repo.
