# Decisions

Architectural decisions, deviations from `MazingiraOps_Implementation_Plan.md` (v1.0, read-only, baseline `ba11ebe833`) with evidence, and new dependencies. Older ADRs remain in `docs/adr/`.

## D-001 Owner rights replace, not extend, the administrator role (pending design, Phase 1)

Defects 4a and 4b are deliberate separation-of-duties rules in the multi-user baseline, not accidental bugs:

- `packages/database/src/seed.ts:115-117` always reconciles `SYSTEM_ADMIN` to a fixed non-operational allowlist, even when an operator has edited the role (`permissionsManagedAt`).
- `apps/api/src/users/users.service.ts:409-419` refuses any `SYSTEM_ADMIN` edit outside that allowlist.
- `WARD_OFFICER` lacks `REPORTS_EXPORT` and `WORK_REVIEW` (`seed.ts:41-54`), so in a one-officer ward no work can reach `APPROVED`. Including `SUBMITTED` work in reports (defect 4c, `report.service.ts:374`) is the workaround for this.

They become defects only under the single-owner mandate. Following plan section 05 ("Bind one existing identity to explicit Makina operations and signing rights … Avoid blanket administrator powers"), the fix should bind the owner identity to an explicit Makina-scoped grant that the seed never rewrites. It should not widen `SYSTEM_ADMIN`. The 4b regression test encodes the baseline symptom (the seed strips grants from the administrator role). It will be restated as "owner rights survive two seed runs" when the binding is designed, and that change will be recorded here.

Fix order: 4a/4b before 4c.

## D-002 Regression tests for baseline defects are committed as expected failures

The mandate requires each known defect as a failing regression test. Committing red tests would leave every commit on the branch failing. They are committed with Vitest `it.fails`: the suite stays green while the defect exists, and the fix commit must change `it.fails` to `it`. That flip is the acceptance evidence. `it.fails` would also pass on an unrelated failure, so the exact assertion failures were captured once with plain `it` and are recorded in `docs/PROGRESS.md`.

## D-003 Hosted AI: documentation contradicts the default (report-only finding)

Code, `.env.example` and `infrastructure/docker-compose.yml` default `AI_ENABLED` to false, and `docs/IMPLEMENTATION_PLAN.md:64` requires provider approval before enabling it. `docs/RAILWAY.md:81-84` instructs setting `AI_ENABLED=true` with Groq. The live Railway configuration was not inspected (out of bounds). See `docs/PROGRESS.md`, "Hosted AI finding", for the payload. Any change to live configuration is the owner's decision.

## D-004 Plan statements checked against the repository

| Plan statement | Evidence | Outcome |
| --- | --- | --- |
| Upload limit defaults to 15 MiB (section 12) | `apps/api/src/config/config.ts:35` | Confirmed |
| S3 branch of `backup.sh` dumps only PostgreSQL (section 06) | `scripts/backup.sh:37-43` | Confirmed |
| Old drill leaves files in place (section 06) | `scripts/recovery-drill.sh` never empties `DOCUMENT_ROOT` before restore | Confirmed |
| Default admin cannot finalise; ward officer lacks CSV export (section 05) | seed role table; reproduced by tests 4a | Confirmed (see D-001) |
| 14 Dec audit: 57 findings, 4 critical, 12 high (section 16) | Historical. Re-run 19 Dec 2026: production 46 advisories (3 critical, 9 high); development 15 (2 critical, 4 high) | Superseded by current counts |
| Zod 4 checks ran on c7f091c (mandate section 4) | `c7f091c` is not present in the local clone | Not verifiable locally |

## Dependencies

No new dependencies have been added.
