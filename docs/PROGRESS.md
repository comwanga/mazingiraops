# Progress

Mandate: pilot Phases 0–3 of `MazingiraOps_Implementation_Plan.md` (v1.0, read-only). Decisions and deviations: `docs/DECISIONS.md`. Synthetic data only; the live Railway service has not been touched.

## Current state

- Phase 0, initial assessment complete (19 Dec 2026). Owner decision: TOTP is the second factor.
- Emergency Next.js hotfix ready for owner review (19 Dec 2026): branch `hotfix/next-16.5.3`, commit `084813d930c2fdf1ee28a0c06023fabcd4b30cf6` (signed), on `origin/main` (`ba11ebe833`). Not pushed or deployed.
- Work branch: `phase0/baseline-defect-tests` (local, not pushed), based on `main` at `ba11ebe833`.

## Emergency package: Next.js hotfix

Railway deploys `main`: `docs/RAILWAY.md:6` ("Select `main` as the production branch and enable automatic deployments"), and `.github/workflows/production-status.yml` reconciles `railway-app[bot]` production deployments (mazingiraops.xyz) against the current `main` commit. A merge to `main` therefore redeploys both the api and web services.

Change: `apps/web/package.json` next `^16.3.5` → `^16.5.3`; root `pnpm.overrides` sharp `>=0.35.4` → `>=0.35.6`; lockfile (next, `@next/*`, `@swc/helpers`, sharp and `@img/*` binaries, `semver` 7.8.6 for sharp). No application code changed. The sharp override had to move: next 16.5 asks for `^0.35.6`, but the override rewrote that range to `>=0.35.4`, which the locked 0.35.4 satisfied. sharp resolves to one version, so the API moves to 0.35.6 too.

Production web image, before → after (inspected inside the built images): Debian 12, glibc 2.36 in both; next 16.3.5 → 16.5.3; sharp 0.35.4 → 0.35.6; libvips 1.3.3 → 1.3.5. API image sharp 0.35.4 → 0.35.6.

Verification on the hotfix tree (commands as in package 01, with the script-shell workaround):

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Pass |
| lint, build (`▲ Next.js 16.5.3 (Turbopack)`), typecheck | Pass |
| `pnpm test` | Pass: api 115, validation 42, web 34 |
| `pnpm --filter @ward-ops/api test:integration` | Pass: 12 files, 147 tests (covers the evidence image pipeline on sharp 0.35.6) |
| API and web images | Pass |
| Smoke: API + web on an isolated network, empty database | API `/health/live` ok; `/login` 200 with CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP unchanged; `/dashboard` without a session → 307 `/login`; proxy `GET` and `HEAD /api/v1/auth/me` → API 401; `/_next/image` logo → 200, 96×96 PNG; static logo 200 |
| `pnpm audit --prod` | 3 critical / 9 high → **0 critical / 6 high** (all 17 next and 1 sharp advisories cleared) |
| `pnpm audit --dev` | Unchanged: 2 critical / 4 high (not affected by this package) |
| CI audit step `pnpm audit --prod --audit-level high` | Still fails (expected) |

Advisories remaining after the hotfix (critical and high):

- Production, high: `nodemailer` 9.1.1 (GHSA-v53p-9fqp-m79j, GHSA-prgh-xp8r-p3m5; fix ≥10.1.4 for all its advisories, a major version); `@nestjs/platform-fastify` 11.2.1 (GHSA-9c5c-9qcx-q35q; fix 11.2.4); `zod` 4.6.5 (GHSA-mrhx-c7xc-m3w5; fix 4.6.6); `unzipper` 0.10.14 via `exceljs` (GHSA-2756-j7rr-9464; fix 0.12.5); `source-map-js` 1.2.1 (GHSA-68fv-2mgg-jv7q; fix 1.2.2, build-time).
- Development: critical `vite` 6.4.3 (GHSA-p4f5-76q4-ffq7; pinned by the root override) and `cross-spawn` 7.0.6 (GHSA-ghv9-86vm-4v8m); high `vite` (GHSA-587h-7wmj-h5pm), `cross-spawn` ×2, `source-map-js`.

The 15 December advisories are published in the Next.js repository but not yet in the GitHub global advisory database that `pnpm audit` reads, so the audit neither lists nor confirms them. The fix rests on 16.5.3 ≥ 16.5.2 (`gh api repos/vercel/next.js/security-advisories`; v16.5.2 release notes).

December 2026 advisories (fixed in 16.5.2): applicability from code evidence.

| Advisory | Precondition | This application | Applies |
| --- | --- | --- | --- |
| GHSA-4f2j-f7g9-g3gf (high) credential disclosure via Server Action redirects | Vercel-hosted, Server Actions redirecting through an app route | No `"use server"` anywhere; hosted on Railway | No |
| GHSA-rq6j-fh97-5944 (high) unsafe `distDir` | custom `distDir` inside a static root | `distDir` not set (default `.next`) | No |
| GHSA-88fg-wmqf-r2vf (high) HEAD DoS on streaming Route Handlers | streaming handler exporting GET without HEAD, with a producer that keeps generating | `app/api/v1/[...path]/route.ts` exports GET without HEAD and returns `upstream.body`. Upstream bodies are finite API responses (401 JSON when unauthenticated, verified by HEAD smoke) | Shape present; unbounded producer not found. Not established |
| GHSA-8887-pcm3-cj28 (high) TIFF DoS in `/_next/image` | attacker-controlled bytes served from a same-origin route | Evidence is re-encoded to JPEG (`image-pipeline.ts`); medical uploads limited to PDF/JPEG/PNG by magic bytes; both need a session | No TIFF can be stored; not established |
| GHSA-7v27-pfr2-q832 (high) PNG DoS via remote images | `images.remotePatterns` with an attacker host | No `images` config | No |
| GHSA-v7pf-f7p7-pj9g (moderate) XSS via `<Link>` prefetch | `<Link href>` influenced by attacker input | All hrefs are literals; dashboard queue hrefs are constants from `dashboard.service.ts:157,164` | No |
| GHSA-v3w4-h9c5-whmh (moderate) middleware bypass via duplicate query params | matcher with query conditions guarding the destination | Matcher is path-only; middleware only redirects when no cookie; the API authorizes every request | No |
| GHSA-ccxq-p9j9-rxm5 (moderate) Turbopack font fetching | `next/font/google` | Not used | No |

Earlier advisories that drove the hotfix: GHSA-2464-fhr4-w9xw (critical, fixed 16.4.1) is a libvips memory bug reached through the optimizer when sharp is older than 0.35.5 on glibc Linux. All three preconditions held in the baseline production image (glibc 2.36, sharp 0.35.4, optimizer enabled via `next/image` in `BrandLogo.tsx`, `/_next/image` outside the middleware matcher). No unauthenticated route serving attacker-controlled images was found, so practical exploitability was not established; it has to be treated as exposed until deployed. Only `BRANDING.logo` (a static PNG) is passed to `next/image`; no SVG or user-supplied image is.

Upgrade notes (nextjs.org/blog/next-16-4, /next-16-5, /docs/app/guides/upgrading, read 19 Dec 2026): no breaking-change section; nothing on middleware semantics, Route Handlers, HEAD, image defaults, standalone output, Node minimum or headers. Default-on changes that touch this app: Turbopack GC (build cache only), upgrade nudges in `next build` output, React 19.3 (already installed). The posts do not contain the statement that middleware is not an authorization boundary; that wording comes from the mandate and was not found in these sources.

### Authorization inventory (report only, no changes)

- Web: every protected page (`absences`, `access-requests`, `account/password`, `attendance`, `audit`, `dashboard`, `reports`, `staff`, `worklogs`) is a client component that renders no data server-side and loads data from `/api/v1/*`. The server components (`layout`, `/`, `/offline`) carry no protected data. There are no Server Actions. The only Route Handler is the proxy, which forwards the cookie and does no authorization itself. Middleware redirects to `/login` when the `ward_session` cookie is absent; it is a convenience, not a boundary. Protected page bundles are downloadable without a session (code, no data).
- API: three global guards (`auth.module.ts:16-18`): session, capability, CSRF. 60 of 67 endpoints require a session, and 51 of those also declare a capability. The other nine are session-only: `auth/logout`, `auth/me` and `auth/change-password` act on the caller's own account; absence actions and work-log actions check the capability per action plus ward scope in the service; `dashboard` and the three `organisations` reads filter by accessible scope.
- Public by design: `POST /auth/login`, `POST /auth/bootstrap` (setup token, only while no administrator exists), `POST /attendance/sessions/:token/check-in`, `POST /users/access-requests` (self sign-up), `GET /organisations/public` (county/sub-county/ward names), `GET /health/live`, `GET /health/ready`.
- No route relies only on middleware. Findings for their packages: remove public sign-up and the `/register` page (package 03); retire token check-in after the private register (package 04); review whether `/auth/bootstrap` stays once the owner exists (package 03).

### Rollback

Revert `084813d` (or redeploy the previous Railway deployment). There is no schema or data change, so rollback restores next 16.3.5 / sharp 0.35.4 and with them the vulnerabilities.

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
| P0-2 | Upgrade `next` to ≥16.5.2 (with sharp ≥0.35.6) | – | **Ready for review**: `hotfix/next-16.5.3` @ `084813d`. Merge and redeploy are the owner's action. |
| P0-3 | Dev tooling: remove the `vite` 6.4.3 pin (→ ≥6.4.6), `@vitest/mocker`, `cross-spawn` | – | `pnpm audit --dev` clears critical/high; all suites pass |
| P0-4 | API dependencies: `@nestjs/platform-fastify`, `zod`, `fastify`, transitive refresh | – | Audit clears; integration suite passes |
| P0-5 | `nodemailer` 10 (major) | – | Reminder delivery tests pass; separate change |
| P0-6 | `unzipper` via `exceljs`: establish reachability, then upgrade or override | – | Evidence recorded; staff import tests pass |
| P0-7 | Package 02 recovery: back up the object store (local and S3) with a checksum manifest; restore into a new database and **empty** storage; drill fails when one object is missing | – (S3 test target: Owner) | Plan 06 steps 1–4; phase 0 test: restore original files into empty storage, omitted file fails |
| P0-8 | Owner second factor: TOTP (owner decision, 19 Dec 2026), recovery codes, session revocation, fresh authentication for sign-off | – | Plan 06 "Private by default"; lost-phone recovery drill |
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

1. **Next.js hotfix (urgent, live):** ready for review on `hotfix/next-16.5.3` (`084813d`). Merging to `main` and the resulting Railway redeploy are the owner's action.
2. **Hosted AI (live):** check whether Railway has `AI_ENABLED=true` and `AI_API_KEY` set. If so, decide whether to disable it.
3. **Second factor:** decided, TOTP (no new dependency; RFC 6238 on `node:crypto`).
4. **S3 test target for P0-7:** the local storage driver can be drilled without new tooling. Testing the S3 path needs an S3-compatible container (for example MinIO, AGPL-3.0, test-only). Owner choice.
