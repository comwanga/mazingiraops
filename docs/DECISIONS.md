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
- GHSA-2464-fhr4-w9xw is cited as critical: CVSS 4.0 9.5 from the GitHub advisory record (`CVSS:4.0/AV:N/AC:L/AT:P/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H`), and CVSS 3.1 10 from the GitLab advisory database (https://advisories.gitlab.com/npm/next/GHSA-2464-fhr4-w9xw/, read 19 Dec 2026: "Impact 10 CRITICAL", `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H`). The GitHub record carries no 3.1 score. Earlier entries attributed the 3.1 figure to the owner; that is corrected here (owner instruction, 19 Dec 2026).
- Release route changed to option A (owner, 19 Dec 2026): the agent fast-forwarded `main` to `084813d`. See D-009 for the release and its outcome.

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

## D-009 Hotfix pushed; production deploy halted by the hosting plan (19 Dec 2026)

- `main` was fast-forwarded from `ba11ebe833` to `084813d` at 19:26:04 UTC (no force-push). Pre-push checks passed: `main` unchanged, one signed commit, the diff limited to next/sharp, no migration or seed change. No GitHub rule applied to the push (D-012 covers the ruleset).
- Defect 4b: the hotfix adds nothing to the pre-deploy seed; no new data-loss risk from this commit. 4b remains open for package 03.
- CI on `084813d` (run 50529645224): migrations and seed, Docker build and smoke passed; lint, build, typecheck and unit tests passed; the production audit step failed with 6 high, 17 moderate, 5 low, which are exactly the advisories covered by D-006. No new finding.
- Railway created no deployment record and posted no commit status for `084813d`. In September it created one within six seconds of a push. Production kept serving the previous build (unchanged `/login` asset fingerprint at 19:25, 19:36, 19:40 and 19:46 UTC). The owner reported that Railway halted deploys because the subscription plan lapsed, and directed work to continue locally until the owner restores it.
- Consequence: the vulnerable build (next 16.3.5, sharp 0.35.4) stays publicly reachable and the exposure window stays open. Post-deploy verification is pending; the pre-deploy baseline (19:25 UTC) is kept for comparison. Whether to restrict public access to the web service in the meantime is the owner's decision.
- Owner direction (19 Dec 2026): the gate "no other package starts until the hotfix is live" is replaced by continuing the remaining packages locally.

## D-010 unzipper/exceljs: deferral not applied, package stopped (19 Dec 2026)

- The mandate allows a documented deferral only if no uploaded file is parsed through ExcelJS's file-reading path, and says to stop the package otherwise. Uploaded `.xlsx` staff rosters are parsed by ExcelJS: `staff.controller.ts:44-57` reads the multipart file into a buffer and calls `parseStaffImport`, which calls `workbook.xlsx.load(...)` (`staff-import.ts:105-107`). The condition is not met, so the package stopped and no deferral is recorded.
- Code evidence on where unzipper sits (exceljs 4.4.0, installed): `xlsx.load` unzips with JSZip (`lib/xlsx/xlsx.js:279`, `JSZip.loadAsync`); `xlsx.read(stream)` and `xlsx.readFile` collect the bytes and call `load` (`xlsx.js:49-55, 244-255`). `unzipper` is required only by the streaming `WorkbookReader` (`lib/stream/xlsx/workbook-reader.js:5`, `unzip.Parse`), which the application never calls. GHSA-2756-j7rr-9464 (high, `unzipper` ≤0.12.4, fixed 0.12.5) is a Zip Slip in path validation when extracting to disk. On this evidence the uploaded roster does not reach `unzipper`, but it does reach JSZip 3.10.1 with untrusted input (bounded by `maxUploadBytes`, 5 MiB by default).
- Presence: `unzipper` 0.10.14 and `glob` 7.2.3 (GHSA-c6wh-w8c3-cv3g, moderate) are in the API image's dependency tree; they are not in the web image.
- Options for the owner: (a) accept the evidence above and approve a documented deferral; (b) override `unzipper` to `^0.12.5` (untested under exceljs's streaming reader); (c) replace exceljs for roster parsing (new dependency). The advisory remains in the audit in every case.

## D-011 Mailpit for SMTP tests; nodemailer 10.1.4 (19 Dec 2026)

- Mailpit is approved as a test-only container (owner, 19 Dec 2026). Image `axllent/mailpit:v1.35.1`, index digest `sha256:1f1a10999bb1ff72519f4d2693b1e08d878dd90f3beeb6abb5ecf1889f960721` (linux/amd64 manifest `sha256:c77114b22db59fa1ce39612a85f000fd078fc518d8f75283310b7b08a54ade77`). Provenance: the project's README names `axllent/mailpit` on Docker Hub; its `build-docker.yml` workflow pushes each release tag to Docker Hub and `ghcr.io/axllent/mailpit`; the v1.35.1 run succeeded on 13 Dec 2026 and the GHCR digest is the same. Maintenance: MIT licence, not archived, last push 16 Dec 2026, releases every few days.
- Use: CI integration job service and local test runs only, bound to 127.0.0.1, synthetic credentials, version check disabled. Not in any production image or compose file.
- Version: `nodemailer` `^10.1.4`, locked at 10.1.4, the lowest release that clears every nodemailer advisory. 10.6.8 (current) was published on 19 Dec 2026; the releases between them fix code paths the application does not use (attachments, fetch cookies, DKIM, pooling) and harden the address parser further. Moving to the latest 10.x is a separate, later change.
- `@types/nodemailer` stays: nodemailer 10.0.0 keeps the `@types/nodemailer` layout working (changelog), and the API typechecks with it.

## D-012 Repository protection (proposal only, 19 Dec 2026)

See `docs/PROGRESS.md`, "Repository protection proposal". Nothing in the repository settings has been changed.

## D-013 Dependabot pull requests (owner, 19 Dec 2026)

- Closed with a comment, none merged: #101 (next 16.4.5, below `main`), #86 (replaced by #98), #100 and #97 (zod, fastify; covered by `deps/remediation` and #103); then, with owner approval, #84 (vitest 5), #85, #87, #88, #90 (NestJS 12, which only works as one coordinated upgrade) and #89 (`@types/node` 26 while production runs Node 24).
- Left open: #103 (13 minor and patch updates, to review against `deps/remediation`), #98 (nodemailer 10.1.4, to close once D-011 lands), #91 (eslint 10, to check against the `minimatch` advisory).
- Merging a pull request into `main` deploys production, so none is merged without review.

## D-014 Hosted AI: follow-up privacy assessment, no code change (19 Dec 2026)

- The follow-up assessment (`docs/PROGRESS.md`) found that small-count suppression does not stop differencing across overlapping periods and does not make the payload anonymous. The available fixes (minimum period, minimum cohort, dropping or merging health-related statuses, one approved report per period) change what the feature produces, so they are returned for owner approval rather than implemented. Hosted AI stays off; its fallback is the local deterministic narrative, never another provider.

## D-015 Merge without deploying (owner amendment, 19 Dec 2026)

- Production remains on the pre-hotfix image until the Railway subscription is restored. Directly observed at 20:19 UTC: `/login` 200 with the same asset fingerprint as at 19:25, API `/health/ready` ready. The exposure assessment, personal-data inventory and owner checklist (`docs/PROGRESS.md`) apply in full.
- The amendment asks for a pull request from `hotfix/next-16.5.3` to `main` after checking that `main` is still at `ba11ebe833`. That check fails for a known reason: `main` already points at `084813d` (D-009), the same signed commit, fast-forwarded with no squash or force-push. A pull request would be empty, so none was opened.
- Every later package reaches `main` through its own pull request, only after owner review, a rebase onto current `main` and the full combined checks; one at a time, with the checks re-run on `main` after each merge. No package has been reviewed yet, so none has been merged.
- Release rehearsal: after each change to `main`, both production images are built from `main` and run locally with Postgres and Redis on a synthetic database, using Railway's pre-deploy steps (`pnpm db:deploy`, then `node packages/database/dist/seed.js`), followed by the post-deployment checks. These results are labelled "local rehearsal" and are never production verification.
- When the subscription is restored: no deploy by the agent. Report the `main` commit that would deploy, every change merged since `084813d`, and the latest rehearsal; wait for the owner, then run the deferred post-deployment checks.

## D-016 API image: runtime dependencies only (20 Dec 2026)

- The API image installs production dependencies for `@ward-ops/api` and its workspace packages only, in a separate stage; the build stage is unchanged (`build/api-prod-image`, `b94de76`).
- `prisma` (CLI) moves to `dependencies` of `@ward-ops/database`: Railway's pre-deploy step runs `prisma migrate deploy` inside the API image, so the CLI is a runtime need there. Same version (5.22.0).
- `apps/web` is deleted inside that stage before the install. Observed: with `--filter "@ward-ops/api..."`, pnpm 8.15.9 still installed the web app's production dependencies (next with both SWC builds, react), about 430 MB. Deleting the folder inside the stage keeps the frozen lockfile and changes no file in the repository.
- Consequence: `pnpm db:migrate-legacy` and `pnpm recovery-drill` no longer run inside the API image (no `tsx`, no full install). Neither is part of deploying. The compiled legacy migrator remains at `apps/api/dist/migration/cli.js`.
- Not changed: base image, OS packages, paths, `CMD`, `railway.json`, the web image.

## D-017 Merging the Phase 0 packages (owner, 20 Dec 2026)

- The owner asked for the five pull requests to be merged; that instruction is taken as the owner's review. Each went through the D-015 gate one at a time.
- Method: fast-forward of `main` to the pull request head, as for the hotfix. History stays linear, the commit signatures are kept, and GitHub records each pull request as merged. Stacked pull requests (#106, #107) were retargeted to `main` once their base had merged.
- #104 and #108 were rebased onto the then-current `main` and re-signed, and their branches were updated with `--force-with-lease`. In both cases the rebased tree is byte-for-byte the tree of the combined candidate that passed the full checks.
- The production audit step failed on `main` before these merges (28 findings on `084813d`). Each merge lowered the count and none added a failure. "Do not leave `main` failing" is read here as "do not add a failure"; the audit stays red until D-010 is decided.
- After each merge: CI on `main`, then a local rehearsal of that commit (both images, pre-deploy steps twice, the post-deployment checks, in-image sharp, PDF, Excel and SMTP). All passed. These are local rehearsals, not production verification.
- Dependabot #98 (nodemailer 10.1.4) was closed as superseded by #106. #103 was replaced by Dependabot with #110.

## Dependencies

No new project dependencies have been added. Overrides added are listed in D-008. Test-only container: Mailpit (D-011).
