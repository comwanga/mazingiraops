# Progress

Mandate: pilot Phases 0–3 of `MazingiraOps_Implementation_Plan.md` (v1.0, read-only). Decisions and deviations: `docs/DECISIONS.md`. Synthetic data only; the live Railway service has not been touched.

## Current state

- Phase 0, initial assessment complete (19 Dec 2026). Waiting for the owner's decisions listed under Blockers.
- Work branch: `phase0/baseline-defect-tests` (local, not pushed), based on `main` at `ba11ebe833`.

## Initial assessment (mandate section 4)

### 1. Repository state

- Branch `main`, commit `ba11ebe833f9c2e002a2cbe1bdcce3a5c293caf7`, clean apart from the untracked plan files (`MazingiraOps_Implementation_Plan.md`, `.pdf`).
- SSH commit signing is configured (`commit.gpgsign=true`, `gpg.format=ssh`).

### 2. Package 01 baseline on `ba11ebe833`

Environment: Windows 10, Node 24.19.0, pnpm 8.15.9 (matches `packageManager`), Docker 29.8.0, PostgreSQL 16-alpine in an isolated local container (`127.0.0.1:55441`, synthetic database `ward_ops`).

Environment issue: the user-level `~/.npmrc` sets `script-shell=cmd.exe`. pnpm then runs lifecycle scripts as `cmd.exe -c …`, which cmd ignores, so the Prisma postinstall hangs forever. Every pnpm command here sets `npm_config_script_shell="C:/Program Files/Git/bin/bash.exe"` (POSIX, like CI). The global file was not changed.

| Step | Command | Result |
| --- | --- | --- |
| Locked install | `pnpm install --frozen-lockfile` | Pass (lockfile unchanged) |
| Prisma client | `pnpm db:generate` | Pass |
| Lint | `pnpm lint` | Pass |
| Build | `pnpm build` | Pass |
| Type check | `pnpm typecheck` | Pass |
| Unit tests | `pnpm test` | Pass: api 115, validation 42, web 34 (191) |
| Migrations | `pnpm --filter @ward-ops/database db:deploy` | Pass: 14 migrations applied to an empty database |
| Seed, run 1 | `pnpm --filter @ward-ops/database db:seed` | Pass |
| Seed, run 2 | same | Pass; 24 capabilities, 9 roles, 80 role grants, Nairobi 17 sub-counties / 85 wards (the integration harness adds a Mombasa/Likoni fixture) |
| Integration tests | `pnpm --filter @ward-ops/api test:integration` | Pass: 12 files, 147 tests (376 s) |
| API image | `docker build -f infrastructure/Dockerfile.api .` | Pass (530 s) |
| Web image | `docker build -f infrastructure/Dockerfile.web .` | Pass (99 s) |
| Compose config | `docker compose config --quiet` (infrastructure/) | Pass |
| Runtime smoke | API image on an empty database: `/health/live`, `/health/ready` | Pass: live `{"status":"ok"}`; ready HTTP 200 `{"status":"ready","checks":{"database":"up","storage":"not_configured","redis":"not_configured"}}` |
| Audit, production | `pnpm audit --prod` | **Fail**: 46 advisories (3 critical, 9 high, 28 moderate, 6 low) |
| Audit, development | `pnpm audit --dev` | **Fail**: 15 advisories (2 critical, 4 high, 8 moderate, 1 low) |

CI on `main` would now fail its `pnpm audit --prod --audit-level high` step. The advisories were published after the last green run. CI itself was not re-run (no push).

Audit findings, highest first (installed → patched):

| Severity | Package (path) | Installed → fixed | Relevance |
| --- | --- | --- | --- |
| Critical ×3, high ×2 | `next` (web) | 16.3.5 → ≥16.4.5 | GHSA-2464-fhr4-w9xw is unauthenticated RCE in the Image Optimization API. `components/BrandLogo.tsx` uses `next/image`, image optimisation is not disabled, and `/_next/image` is outside the middleware matcher. **Applies to any deployment running this version.** Source-supported, not exploited. |
| High ×2, moderate ×9 | `nodemailer` (api) | 9.1.1 → ≥10.1.4 | Address-parser DoS and parsing issues. Reminder email only; major-version upgrade. |
| High | `@nestjs/platform-fastify` (api) | 11.2.1 → ≥11.2.4 | Path-scoped middleware bypass; impact on this app not yet assessed |
| High | `zod` | 4.6.5 → ≥4.6.6 | Memory exhaustion on oversized constrained collections |
| High | `sharp` | 0.35.4 → ≥0.35.5 | librsvg CVE; the image pipeline handles uploads |
| High | `unzipper` (via `exceljs`, staff import) | 0.10.14 → ≥0.12.5 | Zip Slip on extraction to disk; whether `exceljs` reaches it is not yet established |
| High | `source-map-js` | 1.2.1 → ≥1.2.2 | Build-time DoS |
| Moderate/low | `fastify`, `@fastify/busboy`, `fast-uri`, `glob`, `semver` | transitive | Lockfile refresh |
| Critical (dev) | `vite` | 6.4.3 → ≥6.4.6 | Pinned to the vulnerable 6.4.3 by the root `pnpm.overrides`; dev-server RCE |
| Critical/high (dev) | `cross-spawn` | 7.0.6 → ≥7.1.1 | Command injection on Windows (this development machine) |
| Moderate (dev) | `@vitest/mocker`, `minimatch` | transitive | Test tooling |

Full JSON: regenerate with `pnpm audit --prod --json` / `pnpm audit --dev --json`.

### 3. Hosted AI finding (report-only)

- Code, `.env.example` and `infrastructure/docker-compose.yml` default to AI off. AI runs only when `AI_ENABLED` is `true`/`1` **and** `AI_API_KEY` is set (`report-aggregation.ts:888`), and only when a user requests "Draft narrative with AI" (`POST /reports/ai-draft`).
- `docs/RAILWAY.md:81-84` tells the operator to set `AI_ENABLED=true` with Groq (`api.groq.com`, `llama-3.1-8b-instant`). This contradicts `docs/IMPLEMENTATION_PLAN.md:64`, which requires provider approval first. **The live Railway variables were not inspected. The owner must check them.**
- Payload (`structuredAiPayload`, `report-aggregation.ts:861-875`): reporting period; attendance totals by status (including `SICK_OFF`); and per work log: date, activity, `location`, `areasRoads`, trips, staff count, completion status.
- Where `docs/RAILWAY.md:87` is inaccurate:
  - "approved work" also includes `SUBMITTED`, unapproved work (`report.service.ts:374`, defect 4c).
  - `location` (≤160 chars) and `areasRoads` (no maximum length) are officer-entered free text. They can hold names, addresses or other personal details, although the page says free text is excluded. `areasRoads` is not listed at all.
  - "unit" is listed but not sent.
  - Small daily ward totals such as `SICK_OFF: 1` can identify an individual when combined with local knowledge.

### 4. Defect reproductions (synthetic data)

Tests: `apps/api/test/baseline-defects.spec.ts` (unit) and `apps/api/test/integration/baseline-defects.int-spec.ts`. Committed as `it.fails` (D-002). Captured with plain `it` against `ba11ebe833`; every test failed at its final assertion:

| Defect | Test | Baseline result |
| --- | --- | --- |
| 4a admin cannot finalise | administrator finalises Makina daily report | 403, expected 201 |
| 4a officer cannot export | officer exports finalised report CSV | 403, expected 200 |
| 4a officer cannot review | officer approves submitted work | 403, expected < 300 |
| 4b seed resets admin role | grant FINALIZE/EXPORT to admin role, seed twice | grants removed (6 allowlisted capabilities remain) |
| 4c unapproved work included | preview with one `SUBMITTED` log | 1 work log, expected 0 |
| 4d preview text vs figures | preview, add approved log, finalise with preview narrative and hash | 201, expected 409 |
| 4e hash includes time | same facts, `generatedAt` 1 s apart | different hashes |
| 4f change from zero | `compareKpis(5, 0)` | `percentageChange` 100, expected null |
| 4f nobody expected | everyone on leave | `effectiveAttendanceRate` 0, expected null |
| 4g newest session only | morning and later sessions, one check-in each | PRESENT 1, expected 2 |
| 4h plural wording | one activity, one trip | "1 work activities were recorded", "1 trips" |

Commands (from `apps/api`, after `pnpm build`): `npx vitest run test/baseline-defects.spec.ts`; `npx vitest run --config vitest.integration.config.ts test/integration/baseline-defects.int-spec.ts` with `TEST_DATABASE_URL` set.

Branch verification with the tests added (`phase0/baseline-defect-tests`): `pnpm lint` pass; `pnpm typecheck` pass; `pnpm test` pass (api 115 passed + 4 expected fail, validation 42, web 34); `pnpm --filter @ward-ops/api test:integration` pass (13 files, 147 passed + 7 expected fail). In its first version the integration spec left attendance rows behind, and `audit.int-spec.ts` (which deletes employees before attendance) failed four tests with an FK violation. The spec now clears its rows in `afterAll`, and the rerun above is clean.

Existing tests that encode the defective behaviour and must change with the fixes: `report.int-spec.ts:483` (expects `SUBMITTED` work and "1 work activities"), `report-aggregation.spec.ts:101,110` (plural wording), `report-aggregation.spec.ts` comparison tests.

## Backlog (prioritised)

Acceptance criteria come from the plan section named. "Owner" items wait for a decision.

| ID | Item | Depends on | Acceptance |
| --- | --- | --- | --- |
| **Phase 0** | | | |
| P0-1 | Package 01 baseline | – | Done above. CI run outstanding (needs push approval). |
| P0-2 | Upgrade `next` to ≥16.4.5 | – | Audit clears next advisories; web build, unit tests and image smoke pass. Live redeploy is the owner's action. |
| P0-3 | Dev tooling: remove the `vite` 6.4.3 pin (→ ≥6.4.6), `@vitest/mocker`, `cross-spawn` | – | `pnpm audit --dev` clears critical/high; all suites pass |
| P0-4 | API dependencies: `@nestjs/platform-fastify`, `zod`, `sharp`, `fastify`, transitive refresh | – | Audit clears; integration suite passes |
| P0-5 | `nodemailer` 10 (major) | – | Reminder delivery tests pass; separate change |
| P0-6 | `unzipper` via `exceljs`: establish reachability, then upgrade or override | – | Evidence recorded; staff import tests pass |
| P0-7 | Package 02 recovery: back up the object store (local and S3) with a checksum manifest; restore into a new database and **empty** storage; drill fails when one object is missing | – (S3 test target: Owner) | Plan 06 steps 1–4; phase 0 test: restore original files into empty storage, omitted file fails |
| P0-8 | Owner second factor (TOTP or passkey), recovery codes, session revocation, fresh authentication for sign-off | Owner: method | Plan 06 "Private by default"; lost-phone recovery drill |
| P0-9 | Correct `docs/RAILWAY.md` AI guidance and payload description | Owner | Docs match code and plan section 03 |
| **Phase 1** | | | |
| P1-1 | Package 03 private access: owner binding to Makina (fixes 4a, 4b), remove sign-up / access requests / role editing, server-side Makina write scope | P0-8 | Plan 16 #03: reject another account and other-ward writes; owner can operate and export after two seeds; health probes still work |
| P1-2 | Fix 4e (hash excludes generation time) | – | 4e test passes; old snapshots still verify |
| P1-3 | Fix 4d (finalise compares reviewed snapshot hash) | P1-2 | 4d test passes; changed preview rejected |
| P1-4 | Fix 4c (approved work only) | P1-1 | 4c test passes; `report.int-spec.ts:483` updated |
| P1-5 | Fix 4f (no-baseline and nobody-expected states) | – | 4f tests pass; PDF and web render "no baseline" / "nobody expected" |
| P1-6 | Fix 4h (singular/plural) | – | 4h test passes |
| P1-7 | Package 04 daily register: all sessions per day (fixes 4g), dated leave, register closure, Nairobi time display, confirmed-work rule | P1-1 | The five tests in plan section 07; daily totals reconcile to the month on one synthetic month |
| **Phase 2** | | | |
| P2-1 | Python worker and jobs table (queue, lease, retry key, review) | P1 accepted | Plan 04 job lifecycle; retry never issues a second document |
| P2-2 | PostGIS migration (CI image change), package 06 geography, source-labelled provisional boundaries | P2-1 | Plan 08/09; create a point, route and area without code |
| P2-3 | Package 07 offline capture: local drafts, upload retry, duplicate detection, conflict prompts | P2-2 | Phone test (plan 09) |
| **Phase 3** | | | |
| P3-1 | Complaints, inspections, incidents, visits, referrals, actions, verified closure | P2 accepted | Plan 10; overdue referral on Today; recheck closes with evidence |

## Known limitations

- `pnpm audit` results depend on the advisory database on the day they are run.
- Packaging: `.dockerignore` excludes only root-level `*.md`, and the API runtime stage copies the whole build context, so `docs/`, `scripts/` and any untracked root files reach the image. Low priority.
- `it.fails` also passes on unrelated failures (D-002).
- `apps/api/tsconfig.json` includes only `src/**`, so `pnpm typecheck` does not type-check API tests (Vitest transpiles them without checking). This predates the mandate.
- `apps/web/next-env.d.ts` as committed is in the pre-16.3 format; `next build` rewrites it. The regenerated file was not committed.
- `/health/ready` reports `ready` while object storage is `not_configured`. Review this under P0-7.
- Nest logs a `LegacyRouteConverter` warning for `/api/v1/*` at startup (auto-converted).
- Integration specs share one database and are not isolated from each other (see branch verification above).

## Blockers and owner decisions

1. **Next.js RCE (urgent, live):** the live service very likely runs Next 16.3.5 with `/_next/image` exposed. Upgrading and redeploying it is the owner's action.
2. **Hosted AI (live):** check whether Railway has `AI_ENABLED=true` and `AI_API_KEY` set. If so, decide whether to disable it.
3. **Second factor method (P0-8):** TOTP needs no new dependency (RFC 6238 on `node:crypto`). Passkeys need a WebAuthn library (new dependency). This is a security-architecture decision.
4. **S3 test target for P0-7:** the local storage driver can be drilled without new tooling. Testing the S3 path needs an S3-compatible container (for example MinIO, AGPL-3.0, test-only). Owner choice.
