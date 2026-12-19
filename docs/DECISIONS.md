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

## D-005 Next.js hotfix target and sharp override (19 Dec 2026)

- Target `next` 16.5.3, the current `latest`. It is at least 16.5.2, which fixes the 15 December advisories, and its release notes list only backported bug fixes. The Dependabot branch `next-16.4.5` is not enough, because it misses the December fixes.
- Branch from `origin/main`, because repository evidence shows Railway deploys `main` (`docs/RAILWAY.md:6`, `production-status.yml`). The branch contains no Phase 0 commits.
- Raise the root sharp override floor from `>=0.35.4` to `>=0.35.6` instead of removing it. This is the smallest change that lets next 16.5's `^0.35.6` take effect. Removing the override is a broader decision left to P0-4. Side effect: the API's sharp also moves to 0.35.6, which the integration suite covers.
- `next` 16.5 adds the optional `@next/safe-image-optimization` platform packages (used only with `experimental.imgOptSafeMode`, which is not enabled). They are dependencies of next itself, not new project dependencies.
- The December advisories are missing from the GitHub global advisory database that `pnpm audit` uses. Applicability was assessed from the Next.js repository advisories and code evidence (`docs/PROGRESS.md`).

## D-006 Emergency release on a red audit (owner, 19 Dec 2026)

- The owner approved `084813d` as an isolated emergency release although `pnpm audit --prod --audit-level high` fails. The exception covers only the advisories already reported, listed below; every non-audit check must pass. Any new or unexpected security finding requires reassessment before release. Nothing else (including zod and `@nestjs/platform-fastify`) goes into this release.
- GHSA-2464-fhr4-w9xw is cited as critical, CVSS 4.0 9.5 (GitHub advisory record) and CVSS 3.1 10.0 (owner; the GitHub record carries no 3.1 score).
- Released by the owner (option B). Post-deploy verification results are recorded after the owner confirms the deploy.

Outstanding advisories covered by the exception, and the remediation required:

| Advisory | Package (path) | Scope | Remediation |
| --- | --- | --- | --- |
| GHSA-v53p-9fqp-m79j, GHSA-prgh-xp8r-p3m5 (high); GHSA-39m8-27wv-hr27, GHSA-4ffr-jq9g-5ffx, GHSA-4g23-2xm8-66gc, GHSA-6vj9-mwq6-2f5v, GHSA-85x2-q946-cp5h, GHSA-8c8m-p3m8-cjg8, GHSA-8vvx-rff5-p5rq, GHSA-g57g-f23g-4646, GHSA-g73g-hqqh-jr95, GHSA-m943-m63m-w62w (moderate) | `nodemailer` 9.1.1 (api) | production | Major upgrade to ≥10.1.4, review call sites (P0-5) |
| GHSA-9c5c-9qcx-q35q (high) | `@nestjs/platform-fastify` 11.2.1 (api) | production | 11.2.4 (P0-4) |
| GHSA-mrhx-c7xc-m3w5 (high) | `zod` 4.6.5 (validation, api, web) | production | 4.6.6 (P0-4) |
| GHSA-2756-j7rr-9464 (high) | `unzipper` 0.10.14 (api › exceljs) | production | Find whether untrusted archives reach it; exceljs update or override (P0-4) |
| GHSA-68fv-2mgg-jv7q (high) | `source-map-js` 1.2.1 (web › next › postcss; dev: vitest › vite › postcss) | production per audit | 1.2.2; verify whether it ships in the web image |
| GHSA-gxm5-99cw-xjw9 (moderate) | `@fastify/busboy` 3.2.1 (api › @fastify/multipart) | production | ≥3.2.2 |
| GHSA-389g-gv7q-r4x8 (low) | `fastify` 5.12.5 (api) | production | ≥5.12.6 |
| GHSA-w74x-v6f9-j3xg, GHSA-wjr9-j795-jxcr (moderate); GHSA-333x-w4r6-6crp, GHSA-xhq7-xmqj-769h (low) | `fast-uri` 3.1.8, 4.2.1 (api › fastify) | production | ≥3.1.9 / ≥4.2.3 |
| GHSA-c6wh-w8c3-cv3g (moderate) | `glob` 7.2.3 (api › exceljs) | production | With the exceljs decision |
| GHSA-rfgr-cjwv-66j6 (moderate) | `semver` 7.8.5 (api › fastify; dev › typescript-eslint) | production and development | ≥7.8.6 |
| GHSA-p4f5-76q4-ffq7 (critical), GHSA-587h-7wmj-h5pm (high), GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw, GHSA-rq7h-c2jc-7f22 (moderate), GHSA-9jrq-w75r-8gcw (low) | `vite` 6.4.3 (root override; vitest) | development | Find why it is pinned; ≥6.4.6 (P0-3) |
| GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp (moderate) | `@vitest/mocker` 4.1.11 | development | vitest ≥4.1.12 |
| GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249 (moderate) | `minimatch` 10.2.6 (typescript-eslint) | development | ≥11.0.8 |
| GHSA-ghv9-86vm-4v8m (critical), GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f (high) | `cross-spawn` 7.0.6 | development | Targeted update (P0-3) |

## D-007 Hosted AI payload restrictions (19 Dec 2026)

- Hosted AI stays configurable but off. The payload rules apply if the owner ever approves a provider.
- Small-count threshold 5: any attendance status count from 1 to 4 is sent as `"<5"`. Zero and counts of 5 or more are sent as they are. The rule applies to every status, not only absence statuses, so the marker itself reveals nothing about which status is sensitive.
- `activity` is treated as free text and excluded, alongside `location` and `areasRoads`. Evidence: `createWorkLogSchema` accepts any 3–160-character string, and the web form labels the field "Activity / description".
- Approval is checked against the database at request time (`status = APPROVED`) rather than taken from the snapshot, which does not record status. With no approval information the work list is empty.
- The branch is based on `084813d` rather than the current `origin/main`, so it applies cleanly after the hotfix lands.

## D-008 Dependency remediation approach (19 Dec 2026)

- Order changed from the mandate's starting order: unzipper/exceljs was investigated before nodemailer, and source-map-js before the development group, because nodemailer is a major upgrade likely to stop for approval, while the others are small. zod and the Fastify stack stayed first: they are production request handling.
- Range-scoped `pnpm.overrides` (for example `"fast-uri@>=3.0.0 <3.1.9": "^3.1.9"`) are used for vulnerable transitive packages. `pnpm update -r --depth Infinity <pkg>` was tried for `fast-uri`, `semver` and `@fastify/busboy`: each run also moved rollup, postcss, nanoid, tslib and others, so it is not targeted. The range form leaves non-vulnerable versions alone and is inert once upstream ranges move past it. Added: `@fastify/busboy@<3.2.2`, `cross-spawn@>=7.0.0 <7.1.1`, `fast-uri@>=3.0.0 <3.1.9`, `fast-uri@>=4.0.0 <4.2.3`, `semver@>=7.0.0 <7.8.6`, `source-map-js@<1.2.2`.
- Version choices: `@nestjs/platform-fastify` 11.2.5, because the advisory recommends it over 11.2.4. `^11.2.5` initially resolved to 11.2.14, so the lockfile was pinned to 11.2.5. The `fastify` override floor follows the existing `>=` pattern (it exists because platform-fastify pins fastify 5.11.3) and resolves to 5.12.10. `source-map-js` uses `~1.2.2` to stay on the patch line (`^` gave 1.3.0). The vite pin moves 6.4.3 → 6.4.6: it was added in #46 (31 Aug 2026), when 6.4.3 was the patched release.
- Held, owner decision needed:
  - `unzipper`/`exceljs`. Options: (a) keep, documented as unreachable (recommended until exceljs publishes a fix); (b) override `unzipper` to `^0.12.5`, which changes the dependencies under exceljs's streaming reader with no test exercising it; (c) replace exceljs (new dependency).
  - `nodemailer` 10. Recommended: upgrade to the current 10.x with a pinned SMTP test container (for example Mailpit) to verify delivery. The container needs owner approval of provenance, licence and maintenance.
- `minimatch` (development, moderate) stays unresolved until typescript-eslint accepts 11.x.

## Dependencies

No new project dependencies have been added. Overrides added are listed in D-008.
