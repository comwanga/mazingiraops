# Progress

Mandate: pilot Phases 0–3 of `MazingiraOps_Implementation_Plan.md` (v1.0, read-only). Decisions and deviations: `docs/DECISIONS.md`. Synthetic data only. No Railway setting, variable or data has been touched; `main` was pushed once, for the hotfix (D-009).

## Current state

As of 20 Dec 2026. Railway deploys are halted (lapsed subscription); production still serves the pre-hotfix build (D-009, D-015). Nothing has been deployed since; whatever `main` holds deploys when the subscription is restored.

- Merged to `main` by fast-forward after owner instruction, one at a time, each followed by CI on `main` and a local rehearsal (D-017):

  | Order | Pull request | `main` after merge |
  | --- | --- | --- |
  | 0 | Next.js hotfix (pushed directly, D-009) | `084813d` |
  | 1 | #105 dependency remediation | `6ae5d9b` |
  | 2 | #106 nodemailer 10.1.4 with SMTP tests | `3c8360c` |
  | 3 | #107 API image, runtime dependencies only | `b94de76` |
  | 4 | #104 hosted AI containment (rebased; was `3a0c378`) | `9dbbc34` |
  | 5 | #108 defect tests and these records | this pull request |

- CI on `main`: lint, build, typecheck, unit tests, migrations, seed (twice), integration tests (including SMTP against Mailpit) and the Docker build and runtime smoke pass. The production audit step still fails: 1 high (`unzipper`, D-010) and 1 moderate (`glob`), down from 6 high, 17 moderate and 5 low on `084813d`.
- Post-deployment checks: **open**, deferred until the first successful deploy.
- Stopped for an owner decision: `unzipper`/`exceljs` (D-010). Proposal only: repository protection (D-012).
- Not started, by mandate: TOTP (02A), the recovery drill (02B), Phase 1.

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

Earlier advisories that drove the hotfix: GHSA-2464-fhr4-w9xw (critical; CVSS 4.0 9.5 per the GitHub advisory record; CVSS 3.1 10 per the GitLab advisory database, `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H`; the GitHub record carries no 3.1 score; D-006) is a memory-safety bug in sharp/libvips reached through the Next.js image optimizer on glibc Linux when sharp is older than 0.35.5. Affected Next.js ranges: ≥10.0.0 ≤15.5.27 and >16.0.0 ≤16.4.0. All preconditions held in the baseline production image (glibc 2.36, sharp 0.35.4, optimizer enabled via `next/image` in `BrandLogo.tsx`, `/_next/image` outside the middleware matcher). No unauthenticated route serving attacker-controlled images was found, so practical exploitability was not established; it has to be treated as exposed until the fix is deployed. Only `BRANDING.logo` (a static PNG) is passed to `next/image`; no SVG or user-supplied image is. The separate sharp advisory GHSA-wq5f-xc86-pv6w (high, librsvg, SVG input) also clears with sharp 0.35.6; the API only calls sharp after `detectType` accepts JPEG or PNG magic bytes (`image-pipeline.ts:45-58`), so SVG does not reach it there.

Upgrade notes (nextjs.org/blog/next-16-4, /next-16-5, /docs/app/guides/upgrading, read 19 Dec 2026): no breaking-change section; nothing on middleware semantics, Route Handlers, HEAD, image defaults, standalone output, Node minimum or headers. Default-on changes that touch this app: Turbopack GC (build cache only), upgrade nudges in `next build` output, React 19.3 (already installed). Correction (owner, 19 Dec 2026, confirmed by reading the page): the statement "Proxy is not an authorization boundary" comes from the Next.js December 2026 security release post (https://nextjs.org/blog/december-2026-security-release, 15 Dec 2026), under "Classification of Proxy (middleware) bypasses", which also says proxy bypasses are no longer classified as vulnerabilities and recommends authorization "close to the data". It is not in the 16.4 or 16.5 release notes or in the advisories. This application already authorizes in the API (inventory below), which is the pattern the post recommends.

### Authorization inventory (report only, no changes)

- Web: every protected page (`absences`, `access-requests`, `account/password`, `attendance`, `audit`, `dashboard`, `reports`, `staff`, `worklogs`) is a client component that renders no data server-side and loads data from `/api/v1/*`. The server components (`layout`, `/`, `/offline`) carry no protected data. There are no Server Actions. The only Route Handler is the proxy, which forwards the cookie and does no authorization itself. Middleware redirects to `/login` when the `ward_session` cookie is absent; it is a convenience, not a boundary. Protected page bundles are downloadable without a session (code, no data).
- API: three global guards (`auth.module.ts:16-18`): session, capability, CSRF. 60 of 67 endpoints require a session, and 51 of those also declare a capability. The other nine are session-only: `auth/logout`, `auth/me` and `auth/change-password` act on the caller's own account; absence actions and work-log actions check the capability per action plus ward scope in the service; `dashboard` and the three `organisations` reads filter by accessible scope.
- Public by design: `POST /auth/login`, `POST /auth/bootstrap` (setup token, only while no administrator exists), `POST /attendance/sessions/:token/check-in`, `POST /users/access-requests` (self sign-up), `GET /organisations/public` (county/sub-county/ward names), `GET /health/live`, `GET /health/ready`.
- No route relies only on middleware. Findings for their packages: remove public sign-up and the `/register` page (package 03); retire token check-in after the private register (package 04); review whether `/auth/bootstrap` stays once the owner exists (package 03).

### Rollback

Revert `084813d` (or redeploy the previous Railway deployment). There is no schema or data change, so rollback restores next 16.3.5 / sharp 0.35.4 and with them the vulnerabilities. If rollback to an affected image becomes unavoidable, restrict public exposure of the web service until a corrected image is available.

### Release (owner approved 19 Dec 2026)

- Approved as an isolated emergency release on a red audit; the exception covers only the advisories already reported (D-006). Nothing else is added to the release.
- Release route: option A (owner, continuation mandate). `main` fast-forwarded `ba11ebe` → `084813d` at 19:26:04 UTC; no force-push (D-009).
- CI on `084813d`: all jobs passed except the production audit step (6 high / 17 moderate / 5 low, the D-006 set; no new finding). `production-status.yml` waits for that job to succeed, so it will not publish a verified production deployment for this commit.
- **Deploy: not happened.** Railway created no deployment record and no commit status. Production still served the previous build at 19:25, 19:36, 19:40 and 19:46 UTC (directly observed: unchanged asset fingerprint on `/login`). The owner reports Railway halted deploys because the subscription lapsed (operator-confirmed); work continues locally (D-009).
- Pre-deploy production baseline, 19:25 UTC (directly observed, no sign-in): `/login` 200 with CSP, HSTS (`max-age=31536000; includeSubDomains`), X-Frame-Options DENY, nosniff, `Referrer-Policy: same-origin`, Permissions-Policy, COOP `same-origin`; API `/health/ready` `{"status":"ready","checks":{"database":"up","storage":"up","redis":"up"}}`; `/health/live` ok; `/_next/image` logo 200, 96×96 PNG; `/dashboard` 307 → `/login`.
- Post-deploy verification: **pending** until a deploy of `084813d` runs. Checks: the four above, compared with the baseline; deployed commit (Railway deployment record or status for `084813d`); runtime versions are not externally observable, so they stay unverified unless the owner reads them in Railway. Owner-only checks: Railway deployment status and build log for both services, the service variables (AI, bootstrap, shared credentials), and the HTTP and application logs.
- Pre-release checks (19 Dec 2026, directly observed): `origin/main` is still `ba11ebe833`; `hotfix/next-16.5.3` is exactly one commit ahead (`084813d`), with a good ED25519 signature; the diff touches only `apps/web/package.json`, `package.json` and `pnpm-lock.yaml`; the working tree is clean apart from the untracked plan files.
- Pre-deploy step: `prisma migrate deploy` then the seed. The hotfix adds no migration and does not touch the seed. Known existing risk: the seed reconciles `SYSTEM_ADMIN` capabilities on every run (defect 4b); this deploy runs it again, as every deploy has.
- Branch protection (directly observed, report only): classic branch protection is not set on `main`. The only ruleset, `ward` (active), has an empty `ref_name.include` list, so GitHub applies none of its rules — pull request with code-owner review, required check `Lint / typecheck / test / build`, CodeQL, non-fast-forward, deletion — to `main` or any branch (`GET rules/branches/main` returns `[]`). The intended release gate is therefore not enforced by GitHub. Fixing the ruleset is the owner's decision.

### Precautionary exposure assessment (report only)

Window start, from repository and GitHub deployment records:

- The web image has used `node:*-bookworm-slim` (glibc) since `75463ad` (15 Aug 2026), with a vulnerable sharp at every commit (0.34.5 → 0.35.3 → 0.35.4) and `next/image` in use from the first commit. Next.js went 15.5.23 → 16.3.4 → 16.3.5, all inside the affected ranges.
- Before 19 Aug the root `railway.json` built the Python service (`Dockerfile`) and then `infrastructure/Dockerfile.api`. `e562138` (19 Aug 2026, 20:53 UTC) first pointed Railway at `infrastructure/Dockerfile.web`, and the first "Mazingiraops / production" deployment record (railway-app, 20:54 UTC) is for that commit. `db0113d` (19 Aug) then added `infrastructure/railway.web.json`.
- Likely start of exposure: **19 Aug 2026 ~20:54 UTC**, about eight weeks before the advisory was published (14 Oct 2026) and continuing until the hotfix is live. Treat the whole period as the window, not just the time since publication or since 16.3.5 (21 Sep).
- 33 PR preview environments also ran (17 Aug – 21 Sep); all are now `inactive`. Whether they built the web image and were publicly reachable is not shown.
- What the repository cannot show: whether each deployment record actually reached the web service and succeeded; any web service settings made in the Railway dashboard (which can override `railway.json`); when the custom domain was attached; what traffic reached `/_next/image`.

Logs: preserve all Railway deployment, build and HTTP logs for the web and API services, Postgres and Redis logs, and the GitHub audit log, before rotating anything or redeploying repeatedly. Look for `/_next/image` requests whose `url` is not the logo, unusual `w`/`q` values, crashes or restarts of the web service, and outbound connections from it. Railway's retention may not cover the full window. Not finding anything suspicious does not prove there was no compromise.

Credential inventory (repository evidence only; no values read):

| Name | Service | Protects | Rotate | Breaks during rotation |
| --- | --- | --- | --- | --- |
| `API_INTERNAL_URL`, `NEXT_PUBLIC_API_URL` | web | Not secret (API address) | – | – |
| `NODE_ENV`, `APP_ENV`, `PORT`, `HOSTNAME`, Railway-injected `RAILWAY_*` | web | Not secret | – | – |
| Session cookie `ward_session` (DB row, token stored hashed) | data passing through web | Every signed-in account | Revoke all sessions (`UserSession.revokedAt`) after the hotfix | Everyone signs in again |
| User passwords | data passing through web (the proxy forwards login and password-change bodies) | Every account, including the owner | Force password change for every account, owner first | Users must reset |
| `DATABASE_URL` (`${{Postgres.DATABASE_URL}}`) | api; scripts use `RAILWAY_PG_URL` | All records | Regenerate the Postgres password in Railway; the reference variable updates; redeploy api | API down until redeploy; backups/scripts using the old URL fail |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (+ `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`) | api | Evidence photos, medical documents, report PDFs | Create a second key, switch, redeploy, delete the old key | Uploads/downloads fail between the switch and redeploy |
| `REDIS_URL` (`${{Redis.REDIS_URL}}`) | api | Dashboard cache, login throttling | Regenerate the Redis password; redeploy | Falls back to PostgreSQL and the in-process limiter |
| `SMTP_USERNAME`, `SMTP_PASSWORD` | api (optional) | Reminder mail sender | Rotate at the provider; redeploy | Reminders stay queued |
| `AI_API_KEY` | api (optional) | Groq account | Revoke at Groq; prefer removing it (AI package) | AI drafts fall back to deterministic text |
| `OWNER_SETUP_TOKEN`, `BOOTSTRAP_ADMIN_EMAIL/PASSWORD/NAME` | api | First administrator creation | Should already be removed (`docs/RAILWAY.md`); remove if present | Nothing once the owner exists |
| Railway account, project tokens, GitHub integration | platform | Deploys, all variables | Review members, tokens and the GitHub app; enforce 2FA | – |
| `GITHUB_TOKEN` in `production-status.yml` | CI | Deployment statuses | Ephemeral per run | – |

What a compromised web process could have reached (inference from code, not observed): every request and response passing through the proxy (session cookies, passwords at sign-in and change, uploaded evidence and medical documents, report PDFs and exports); the API over private networking with the same authority as those requests; Postgres and Redis hosts on the private network, but only with their passwords, which the repository does not place on the web service. The web service's runtime image holds only the standalone build (`Dockerfile.web` runtime stage), not the source tree.

Cannot be verified from the repository: the actual variables on each Railway service (including shared variables that could put API credentials on the web service), whether bootstrap or setup variables are still set, whether `AI_ENABLED` is on, the S3 provider and key scope, Railway log retention, and team membership.

Window dates: the earliest potentially affected deployment is the 19 Aug 2026 ~20:54 UTC record for `e562138`. The repository and GitHub records cannot show that this or any later deployment completed and served traffic; the earliest production state directly observed in this work is the running build on 19 Dec 2026. The window remains open while the previous build is served (D-009).

### Personal data held (report only; from the schema and code, no production data read)

"Sensitive" follows the Data Protection Act 2019, section 2 (among others: health status, family details, sex, biometric data). Locations: DB = PostgreSQL; OS = object storage (S3 in production).

| Data | Where (model or path) | Sensitive |
| --- | --- | --- |
| Staff identity and contact: employee number, full name, phone, email, designation, ward | DB `Employee` | No |
| Area of residence, roster status | DB `EmployeeProfile` | No (residence is high-risk location data) |
| Daily attendance per person, including `SICK_OFF`, `LEAVE`, `OFF_DUTY`; check-in time; review notes | DB `Attendance` | **Yes** (sick-off is health status) |
| Check-in GPS coordinates (6 decimals) | DB `Attendance.latitude/longitude` | No (precise location; high-risk) |
| Absence requests: kind (sick-off, maternity, paternity, compassionate, unpaid leave), dates, free-text reason, review notes | DB `AbsenceRequest` | **Yes** (health, family details, sex by inference) |
| Medical certificates, sick sheets, leave forms, return-to-work forms, as uploaded (PDF, JPEG, PNG; original filename) | OS, metadata in DB `Document` (`sensitivity` MEDICAL by default) | **Yes** (health). Stored as uploaded, so photo metadata such as EXIF location is kept |
| Work-site evidence photos and captions | OS, DB `Evidence` | Possibly (people may be visible). Re-encoded to JPEG by sharp, which drops metadata by default (sharp behaviour; not tested here) |
| Work logs: free-text activity, location, description, challenges, stakeholders; staff counts; vehicle ids | DB `WorkLog*` | Possibly (free text may name people) |
| Report snapshots with per-person roster rows (employee number, name, status including sick-off) | DB `Report.snapshot` | **Yes** |
| Report PDFs (roster table with employee numbers and names); evidence copied into reports | OS, DB `ReportArtifact`, `ReportEvidence` | **Yes** when the roster shows sick-off |
| Attendance CSV export (names, statuses) | Generated on request, not stored | **Yes** |
| User accounts: email, display name, password hash; sessions (token hash, CSRF token); access requests (name, email, password hash, free-text reason) | DB `User`, `UserSession`, `AccessRequest` | No |
| Reminder deliveries: recipient email | DB `ReminderDelivery` | No |
| Audit trail: actor, source IP, request id, details (for example employee numbers) | DB `AuditEvent` | No |

Not designed to be held: signatures, voice recordings, biometric templates. The staff roster import is parsed in memory and not stored as a file.

### Owner checklist (in order; nothing rotated or inspected here)

Deploys are halted (D-009), so steps that need a redeploy wait until Railway is restored. Until the hotfix is live, every new session and password still passes through the vulnerable web process. Do steps 2–7 after the hotfix deploys, or restrict public access to the web service first.

1. **Preserve logs.** Export Railway deployment, build and HTTP logs for web and api, Postgres and Redis logs, and the GitHub audit log, before any redeploy or rotation. Note Railway's retention period. If the logs show access to the data listed above, that is the input for the owner's assessment of a notification duty under the Data Protection Act.
2. **Revoke all sessions.** For example, in the Postgres console: `UPDATE "UserSession" SET "revokedAt" = now() WHERE "revokedAt" IS NULL;`. Check: signed-in browsers are sent to `/login`.
3. **Owner password, then everyone else.** The owner signs in and changes their password (`/account/password`). Then force the others: `UPDATE "User" SET "mustChangePassword" = true WHERE email <> '<owner email>';`. Check: another account is asked to change its password at sign-in.
4. **Remove bootstrap and setup credentials.** Delete `OWNER_SETUP_TOKEN` and `BOOTSTRAP_ADMIN_EMAIL/PASSWORD/NAME` from the api service if present. Check: the API restarts healthy and the owner can still sign in.
5. **Remove hosted AI credentials.** Delete `AI_ENABLED` and `AI_API_KEY`; revoke the key in the Groq console. Check: a report draft shows the deterministic narrative.
6. **Rotate shared credentials.** Look at the web service's variable list and any project-level shared variables. Any database, storage, Redis, SMTP or AI credential found there is treated as exposed and rotated first, in the order of step 7.
7. **Rotate service credentials, one at a time, with a check after each:**
   - Database: change the Postgres user's password in Railway (or `ALTER ROLE`), confirm the api's `DATABASE_URL` reference now holds the new value, redeploy the api. Check `/health/ready` shows `database: up`, then a backup with the new URL. Update any `RAILWAY_PG_URL` used by scripts.
   - S3: create a new access key limited to the bucket, set `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`, redeploy. Check `storage: up` and download one existing evidence photo; then delete the old key and review the provider's access log if one exists.
   - Redis: regenerate the password, confirm `REDIS_URL`, redeploy. Check `redis: up` and one failed sign-in still counts towards throttling.
   - SMTP: rotate at the provider, update `SMTP_USERNAME`/`SMTP_PASSWORD`, redeploy. Check the next reminder run leaves no new `FAILED` deliveries.
8. Review Railway and GitHub access: members, tokens, the GitHub app, two-factor authentication.

## Package: hosted AI containment

Branch `ai/hosted-ai-containment`, commit `3a0c378`, based on the hotfix commit `084813d`. Once the owner fast-forwards `main` to it, that is the same as `origin/main` after the hotfix.

Root cause: `docs/RAILWAY.md` told operators to set `AI_ENABLED=true` with Groq, contradicting `docs/IMPLEMENTATION_PLAN.md:64` (provider approval first) (D-003). If enabled, the payload carried free-text `location` and `areasRoads`, the free-text `activity` (the work-log form labels it "Activity / description"), SUBMITTED work that nobody had reviewed, and exact attendance counts such as one person on sick leave.

Change:

- `docs/RAILWAY.md` no longer recommends enabling AI. It says to keep it off, states that turning it on needs owner approval, and lists every transmitted field. `README.md` matches.
- `structuredAiPayload` sends only `period`, `attendanceTotals` (counts 1–4 sent as `"<5"`; D-007), and per approved work log `date`, `numberOfTrips`, `staffCount`, `completionStatus`.
- `ReportService.aiDraft` looks up which work logs in the snapshot are `APPROVED` at request time, and only when a request could be made. Anything not known to be approved is left out (fail closed).
- Unchanged: the disabled path (`AI_ENABLED` must be exactly `true`/`1` and the key non-empty), the deterministic narrative, preview and finalisation.

Tests: unit tests assert the exact payload (`toStrictEqual`), the exact request body (system prompt plus payload, model settings only), suppression at every count from 0 to 6, fail-closed approval, no free text or identifiers, no request through either global `fetch` or the injected client for four disabled configurations (including disabled with a key), and `AI_ENABLED` parsing. Two integration tests run a real API instance with a stubbed `fetch`: AI enabled with one approved and one submitted log, where the captured body equals the expected payload; and AI disabled with a key, where no request is made. The new payload tests failed before the change. Mutation check: making the service treat every log as approved fails the integration test.

| Check | Result |
| --- | --- |
| frozen install, generate, lint, build, typecheck | Pass |
| `pnpm test` | Pass: api 123 (was 115), validation 42, web 34 |
| integration | Pass: 12 files, 149 tests (was 147) |

Limitations: the live Railway AI configuration is unknown. Removing `AI_ENABLED`/`AI_API_KEY` and revoking any Groq key are owner actions. The deterministic narrative still counts SUBMITTED work (defect 4c, package 03); this package only governs what leaves the system. No image rebuild was needed for this change (application code only); it is covered by the suites above.

### Follow-up privacy assessment (19 Dec 2026, no code change; D-014)

Evidence: `structuredAiPayload` and `aiNarrative` (`report-aggregation.ts`), `ReportService.aiDraft`, `reportAiDraftSchema` (= the preview query: any scope the user can see, any kind including `DAILY`, any period), `config.ts:31-34, 174-177`.

- **Not anonymous.** The payload is aggregate data about a small, identifiable workforce. Counts of 1–4 become `"<5"`; zero and counts of 5 or more are sent exactly. Someone who knows the ward and the date can still learn facts about individuals: a zero says nobody was off sick; a single-ward `DAILY` request describes one team on one day.
- **Small cohorts.** Suppression is per status. With a ward roster of about 30, a day with 5 sick-off is sent exactly. No minimum cohort size or minimum period is enforced.
- **Related totals.** No grand total is sent, but approved work entries carry `staffCount` per date. For a single-day report this approximates the number present, so a suppressed cell can sometimes be narrowed by subtraction from a known roster size.
- **Overlapping periods.** Each request is independent and the period is free. Requests for 1–7 and 1–8 December give exact day-8 counts by subtraction, including counts below 5. The provider sees every request from the same account, so suppression does not survive repeated use. This is the main weakness.
- **Dates and staff counts.** Exact dates with per-log staff counts and trips reveal team size and activity per day; combined with a known roster they support inference about who worked, but carry no names, places or free text.
- **What is not sent.** No ward or scope name, no names, no employee numbers, no locations, no free text. The provider still learns request timing and the API's network address.
- **Configuration paths.** Outbound processing needs `AI_ENABLED` exactly `true` or `1` and a non-empty `AI_API_KEY` (tested). `AI_BASE_URL` accepts any string, including `http://` or another host, so a mistaken value would send the key and payload elsewhere or unencrypted. On any failure the code returns the local deterministic narrative; there is no fallback to another provider. Manual reporting and the deterministic summary do not depend on it.

Preconditions proposed before hosted AI is ever enabled (each changes behaviour, so owner approval first): a minimum period (for example 7 days) and minimum cohort; merge `SICK_OFF` and leave statuses into one "not working" figure, or leave them out; allow only one AI draft per scope and period, so overlapping requests cannot be differenced; require an `https` base URL on an approved host; record a hash of the transmitted payload in the audit event; complete the Data Protection Act impact assessment the README already calls for.

## Package: remaining dependency remediation

Branch `deps/remediation`, based on `084813d`, one signed commit per group. Each group ran the full sequence (frozen install, generate, lint, build, typecheck, unit tests, migrate, seed, integration, both audits) on its own.

| Group | Commit | Change | prod audit (c/h/m/l) | dev audit (c/h/m/l) |
| --- | --- | --- | --- | --- |
| Start (hotfix) | `084813d` | – | 0/6/17/5 | 2/4/8/1 |
| 1 zod | `1efebd6` | zod 4.6.5 → 4.6.6 (api, validation) | 0/5/17/5 | 2/4/8/1 |
| 2 Fastify stack | `1e8567c` | platform-fastify 11.2.1 → 11.2.5; fastify floor 5.12.6 (resolves 5.12.10); range overrides for `@fastify/busboy` → 3.2.7, `fast-uri` → 3.1.9 / 4.2.4, `semver` → 7.8.6 | 0/4/11/0 | 2/4/7/1 |
| 3 source-map-js | `5a72631` | override `source-map-js@<1.2.2` → `~1.2.2` (1.2.4) | 0/3/11/0 | 2/3/7/1 |
| 4 development | `6ae5d9b` | vite pin 6.4.3 → 6.4.6; vitest 4.1.11 → 4.1.12; cross-spawn 7.0.6 → 7.1.2 (range override) | 0/3/11/0 | **0/0/2/0** |

Every group: unit tests api 115 / validation 42 / web 34 and integration 147 pass. The branch tip images build and pass the same smoke as the hotfix (Debian 12, glibc 2.36, next 16.5.3, sharp 0.35.6; `/login` 200 with unchanged headers; `/dashboard` 307; proxy GET/HEAD 401; `/_next/image` logo 96×96 PNG; API live). The API log's `LegacyRouteConverter` warning for `forRoutes("*")` is pre-existing (present in the baseline and hotfix smoke logs).

Exposure, from code:

- zod: the only array schemas (staff import commit, user assignments, capabilities) are parsed in controllers after the global session, capability and CSRF guards; Fastify's default 1 MiB body limit applies. Reachable by signed-in privileged users only.
- `@nestjs/platform-fastify`: the only path-scoped middleware is `RequestLoggingMiddleware` (`app.module.ts:45`); a bypass skipped request logging, not authorization (global guards). No regression test for absolute-form targets was added: it needs a raw socket to a listening server; the fix is upstream.
- `source-map-js`: not in the standalone web image; present in the API image.
- Development tooling: **the production API image ships the entire workspace, including development dependencies** (vite, vitest, eslint, cross-spawn, typescript, next; `node_modules` 795 MB) and `docs/`, `scripts/`, because `Dockerfile.api` runs a full install and its runtime stage copies `/app`. The API process does not run these tools, but they are present in a deployed image. `.dockerignore` excludes only root `*.md`, so an untracked or committed root file such as the plan PDF would be copied into a locally built image. Proposed follow-up (not done; needs approval as a build change): production-only install (`pnpm deploy --prod` or `pnpm prune --prod`) for the API runtime stage and a wider `.dockerignore`.

Held for owner decision (D-008):

- `unzipper` 0.10.14 via `exceljs` 4.4.0 (GHSA-2756-j7rr-9464, high) and `glob` 7.2.3 (moderate). **Stopped, not deferred (D-010):** uploaded `.xlsx` rosters are parsed by ExcelJS (`staff.controller.ts:44-57` → `staff-import.ts:105-107`), which is the condition under which the mandate says to stop. On the code evidence that parse uses JSZip, not `unzipper` (`unzipper` is used only by the streaming `WorkbookReader`, never called). `exceljs` 4.4.0 is the latest release and still asks for `unzipper ^0.10.11`. Owner options in D-010.
- `nodemailer` 9.1.1 → 10.x (2 high, 10 moderate). Call sites: `absence-reminder.service.ts:58` (`createTransport` with host, port, `secure` when port 465, optional auth) and `:166` (`sendMail` with from, to, subject, text); the integration test mocks `sendMail`. Changelog 10.0.0: Node ≥20 (this project runs 24); TypeScript rewrite with ESM and CommonJS builds. Later 10.x entries change SMTP connection deadlines (10.1.0) and how malformed addresses are parsed (10.1.4 onward). Trial on the working tree (reverted): 10.1.4 installs, the API typechecks and unit tests pass. Real SMTP behaviour is untested here: verifying it needs an SMTP test container, which needs owner approval.
- Unresolved: `minimatch` 10.2.6 (2 moderate, development, lint only); the fix is 11.x, outside `@typescript-eslint/typescript-estree`'s `^10.2.2`.

## Package: nodemailer 10 (approved; D-011)

Branch `deps/nodemailer-10`, three signed commits on `deps/remediation`:

- `8f575e6` test: six integration tests (`apps/api/test/integration/smtp-delivery.int-spec.ts`) build the API with SMTP settings pointing at Mailpit, run the reminder job, and read the delivered message back from Mailpit's API. Covered: delivery with authentication (sender, envelope sender, one recipient and no Cc/Bcc, subject, exact text with non-ASCII name, no attachments; delivery row `SENT`); a display-name `SMTP_FROM`; four recipient shapes that the staff email validator accepts, each delivered to exactly that mailbox; wrong password (`FAILED`, "Delivery failed; retry pending", then delivered once on the next run, one delivery row); credentials not configured against a server that requires them (`FAILED`); connection refused (`FAILED`). CI runs Mailpit as a service of the integration job; the README shows the local command.
- `0b51cfa` fix: `nodemailer` `^9.1.1` → `^10.1.4` (locked 10.1.4). Lockfile diff limited to nodemailer.
- `3c8360c` test: the SMTP spec now also clears its staff and leave rows in `afterAll`. Found by the combined check: when it ran before `audit.int-spec.ts` in the same run, that spec's employee cleanup hit a foreign key (4 failures). Reproduced with `--sequence.shuffle.files --sequence.seed=3` and fixed under the same order.

Migration notes reviewed (CHANGELOG 10.0.0 to 10.6.8): the only breaking change in 10.0 is Node ≥20; the TypeScript rewrite keeps the CommonJS entry and the `@types/nodemailer` layout. Call sites: `absence-reminder.service.ts:58` (`createTransport`: host, port, `secure` on 465, optional auth) and `:166` (`sendMail`: from, to, subject, text). No attachments, HTML, pooling, DKIM or OAuth are used. No application change was needed.

| Check | nodemailer 9.1.1 | nodemailer 10.1.4 |
| --- | --- | --- |
| SMTP integration tests (6) | Pass | Pass |
| frozen install, generate, lint, build, typecheck | – | Pass |
| unit tests | – | api 115, validation 42, web 34 |
| migrate, seed | – | Pass |
| integration | – | 13 files, 153 tests (147 + 6) |
| `pnpm audit --prod` (c/h/m/l) | 0/3/11/0 | **0/1/1/0** (only `unzipper` high, `glob` moderate) |
| `pnpm audit --dev` | 0/0/2/0 | 0/0/2/0 |

Retry behaviour: the job has no in-process retry. A failed send leaves the row `FAILED`, and the next hourly run sends it again; the tests confirm this. Error handling is unchanged (the send error is logged with a redacted recipient, and the job carries on).

Limits: Mailpit shows that the SMTP client behaves correctly against a standards-following local server. It does not prove compatibility with the production email provider (TLS on 465 or STARTTLS on 587, its authentication methods, rate limits, bounce handling). The new test file type-checks against the API config; `test-config.ts` has an older type error (`corsOrigins` missing) that `pnpm typecheck` does not see because API tests are outside its scope (Known limitations).

## Package: API production image hardening (approved)

Branch `build/api-prod-image`, commit `b94de76` (signed), on `deps/nodemailer-10`.

Change (`infrastructure/Dockerfile.api`, `packages/database/package.json`, lockfile importer only):

- A `prod-deps` stage installs only the API and its workspace packages with production dependencies (`pnpm install --frozen-lockfile --prod --filter "@ward-ops/api..."`) and runs `prisma generate`. `apps/web` is removed in that stage first: with the filter alone, pnpm 8.15.9 still installed the web app's production dependencies (next with both SWC builds, react, react-dom, qrcode; about 430 MB), observed in the first build of this change.
- The runtime stage copies that tree and the four compiled `dist` folders from the unchanged build stage. Paths, `CMD`, Railway's `preDeployCommand` and `startCommand`, OS packages (`openssl`, `postgresql-client` for `scripts/backup.sh`) and the user are unchanged.
- `prisma` moves from `devDependencies` to `dependencies` of `@ward-ops/database`, because the pre-deploy step runs `prisma migrate deploy` inside this image. No version changes.

Measured on images built from clean checkouts (before = `0b51cfa`, the same code without this change):

| | Before | After |
| --- | --- | --- |
| Image size | 1,510 MB | 801 MB |
| `node_modules` | 797 MB, 425 packages | 265 MB, 236 packages |
| Development tools (vite, vitest, eslint, typescript, tsx, cross-spawn, `@nestjs/testing`) | present | absent |
| Web packages (next, react) | present | absent |
| Executables in `node_modules/.bin` | eslint, tsc, tsserver, tsx, vitest | only `prisma` (database package) |
| Advisory packages present | `unzipper` 0.10.14, `glob` 7.2.3, `minimatch` 10.2.6 (dev advisories), `source-map-js` 1.2.4 | `unzipper` 0.10.14, `glob` 7.2.3 (the two remaining production findings); `minimatch` only 3.1.5 and 5.1.9, which are not affected |
| Prisma engines (debian-openssl-3.0.x), generated client, sharp + libvips 1.3.5 | present | present |

The lockfile audit is the same before and after (prod 0/1/1/0, dev 0/0/2/0), because the lockfile still describes the whole workspace. What changes is what ships: of the remaining development-only advisories, none is in the API image any more.

Local rehearsal of the image (synthetic database, Postgres 16 and Redis 7, `APP_ENV=development` because production mode needs S3): pre-deploy migrate and seed twice (85 wards, 9 roles, 24 capabilities, 80 role grants both times); `/health/ready` ready (database and Redis up, storage `not_configured`); bootstrap, sign-in and `/auth/me` through the web proxy (201, 201, 200); `/login` 200 with the production security headers; `/dashboard` 307; proxy 401; `/_next/image` logo 96×96 PNG. Inside the image with synthetic input: sharp evidence processing (JPEG out; sharp 0.35.6, libvips 8.18.8), a report PDF, an Excel roster parsed by the staff import, and an SMTP send to Mailpit.

Not covered: S3 storage (no approved S3 test container); `pnpm db:migrate-legacy` and `pnpm recovery-drill` need `tsx` or a full install and no longer run inside the API image. Neither is part of the deploy path; the legacy migrator can run as `node apps/api/dist/migration/cli.js`. A wider `.dockerignore` (keeping `docs/`, untracked root files and `apps/web` sources out of the build context) is a separate follow-up.

## Combined integration verification (local)

Candidate `integration/phase0-candidate` @ `f34ce1e` (local only; not for merging). Built from `build/api-prod-image` (`b94de76`, which carries `deps/remediation` and `deps/nodemailer-10`), then signed merge commits of `ai/hosted-ai-containment` (`3a0c378`) and `phase0/baseline-defect-tests`. Every branch starts from `main` (`084813d`). No conflicts; `README.md` auto-merged.

Combined check on a clean worktree, 20 Dec 2026 (directly observed):

| Step | Result |
| --- | --- |
| `pnpm install --frozen-lockfile`, `db:generate`, lint, build, typecheck | pass |
| Unit tests | api 123 passed + 4 expected failures; validation 42; web 34 |
| Migrations, then the seed twice (idempotency) | pass |
| Integration tests (with Mailpit) | 14 files, 155 passed + 7 expected failures |
| `pnpm audit --prod` / full | 0 critical, 1 high, 1 moderate, 0 low (`unzipper`, `glob`) / development-only: 2 moderate |

The first combined run (`05c7bcb`) failed 4 tests in `audit.int-spec.ts`: rows left by the SMTP spec broke its cleanup. Fixed in `3c8360c` (see the nodemailer section) and confirmed under the failing file order before the rerun.

Local rehearsal of the candidate (`f34ce1e`; **local rehearsal, not production verification**): both images built from a clean checkout; Railway's pre-deploy command (`pnpm db:deploy` then the compiled seed) run twice on a fresh synthetic Postgres 16 (85 wards, 9 roles, 24 capabilities, 80 role grants, 0 users both times); `/health/ready` ready (database and Redis up, storage `not_configured`); `/login` 200 with the same security header values as production's 19:25 UTC baseline; `/dashboard` 307 to `/login`; `/_next/image` logo 96×96 PNG; proxied `/api/v1/auth/me` 401 signed out; bootstrap, sign-in and `/auth/me` 201, 201, 200. Inside the API image: sharp, report PDF, Excel roster import and SMTP to Mailpit all worked. API image 801 MB. `APP_ENV=development` (production mode requires S3).

Defect tests 4a–4h still effective: run once as ordinary tests (`it.fails` → `it`, not committed), all 11 failed on their own defect assertions (4a: 403 instead of 201/200/<300; 4b: missing capabilities after the seed; 4c: unapproved work included; 4d: 201 instead of 409; 4e: hash differs; 4f: 100 and 0 instead of null; 4g: 1 instead of 2; 4h: plural wording). None failed on setup, a foreign key or a missing route, which `it.fails` alone would hide (D-002).

## Repository protection proposal (report only; D-012)

Current state (directly observed, 19 Dec 2026): the repository is **public**. Ruleset `ward` (id 20945326, active) targets no branch (`ref_name.include` empty), has no bypass actors, and holds: deletion, non-fast-forward, pull request (0 approvals, code-owner review, thread resolution, stale reviews dismissed), required check `Lint / typecheck / test / build` (strict), CodeQL code scanning (high or higher), and Copilot review. There is no `CODEOWNERS` file, so the code-owner requirement has nothing to enforce. CodeQL default setup is `not-configured` and no analysis exists, so the CodeQL rule would block every merge once the ruleset applies.

Smallest correction, in stages:

Recommendation (owner amendment): apply the ruleset to `main` now, while no deploy depends on CI (Railway is halted), with the dependency audit left out of the required checks until the remaining production highs are fixed. The audit is currently a step inside `Lint / typecheck / test / build`, so leaving it out means either not requiring that check yet (stage 1 below) or moving the audit into its own job so the rest of that check can be required now. The second option is a CI change that needs owner approval; the audit keeps running and stays visible either way.

1. **Now.** Set `ref_name.include` to `~DEFAULT_BRANCH`. Remove the `code_scanning` rule until CodeQL runs (or enable CodeQL default setup first and wait for an analysis on `main`). Remove the `required_status_checks` rule for now: the audit step inside `Lint / typecheck / test / build` is red, so requiring it would block every pull request, including the security fixes. Keep deletion, non-fast-forward and pull request (0 approvals, because a single owner cannot approve their own pull request). Add the repository admin role as a bypass actor in `pull_request` mode, so the owner can merge an urgent fix through a pull request but cannot push directly or force-push. Effect: no force-push or deletion of `main`, every change goes through a pull request.
2. **When the remaining Phase 0 fixes are on `main` and `pnpm audit --prod --audit-level high` passes there.** Add the required checks `Lint / typecheck / test / build`, `Database migrations + seed` and `Production Docker build + runtime smoke`. A new advisory can turn the audit red at any time and block every pull request; the admin pull-request bypass covers that. An alternative is to move the audit into its own job that stays visible but is not required; that is a CI change for the owner to approve, and it does not remove the audit.
3. **After CodeQL has produced results on `main`.** Re-add the CodeQL rule.

Lockout check: with the bypass actor in place, the owner can always merge through a pull request, and as an administrator can still edit or disable the ruleset. Direct pushes to `main` (as used for the hotfix) stop working after stage 1, so future releases go through pull requests.

Before pushing `docs/PROGRESS.md` and `docs/DECISIONS.md`: because the repository is public, the exposure assessment, credential names and reachability notes would become public. The owner should decide whether they belong in the repository or in a private record.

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
| P0-2 | Upgrade `next` to ≥16.5.2 (with sharp ≥0.35.6) | – | **On `main`** (`084813d`); not deployed (Railway halted). Post-deployment checks open. |
| P0-3 | Dev tooling: remove the `vite` 6.4.3 pin (→ ≥6.4.6), `@vitest/mocker`, `cross-spawn` | – | **Ready for review** (`deps/remediation` @ `6ae5d9b`): dev audit 0 critical / 0 high |
| P0-4 | API dependencies: `@nestjs/platform-fastify`, `zod`, `fastify`, transitive refresh | – | **Ready for review** (`1efebd6`, `1e8567c`, `5a72631`) |
| P0-5 | `nodemailer` 10 (major) | – | **Ready for review** (`deps/nodemailer-10` @ `3c8360c`; D-011) |
| P0-6 | `unzipper` via `exceljs`: establish reachability, then upgrade or override | Owner: option | **Stopped** (D-010): uploads reach ExcelJS; unzipper not on that path; owner decides |
| P0-6a | API image: production dependencies only | – | **Ready for review** (`build/api-prod-image` @ `b94de76`) |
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
- Packaging: `.dockerignore` excludes only root-level `*.md`, and the API image's dependency stage copies the whole build context, so `docs/`, `scripts/` and any untracked root files still reach the image (dependencies trimmed in `b94de76`; context not). Low priority.
- `it.fails` also passes on unrelated failures (D-002).
- `apps/api/tsconfig.json` includes only `src/**`, so `pnpm typecheck` does not type-check API tests (Vitest transpiles them without checking). This predates the mandate.
- `apps/web/next-env.d.ts` as committed is in the pre-16.3 format; `next build` rewrites it. The regenerated file was not committed.
- `/health/ready` reports `ready` while object storage is `not_configured`. Review this under P0-7.
- Nest logs a `LegacyRouteConverter` warning for `/api/v1/*` at startup (auto-converted).
- Integration specs share one database and are not isolated from each other (see branch verification above).
- `apps/api/test/test-config.ts` does not set `corsOrigins`, so type-checking the API tests with a test tsconfig reports one error there. It predates the mandate; runtime is unaffected.

## Blockers and owner decisions

1. **Railway subscription (owner):** deploys are halted; production serves the pre-hotfix build. Decide whether to restrict public access to the web service until a deploy is possible. When restored: the agent reports the `main` commit that would deploy and waits (D-015).
2. **Reviews:** done; the five packages are merged (see "Current state"). Open Dependabot pull requests: #110 (replaces #103) and #91, not reviewed.
3. **`unzipper`/`exceljs` (owner):** option (a), (b) or (c) in D-010.
4. **Repository protection (owner):** the staged proposal above; nothing changed.
5. **Public repository (owner):** whether `docs/PROGRESS.md` and `docs/DECISIONS.md` (exposure assessment, credential names, reachability notes) should be published.
6. **Owner checklist:** log preservation, session revocation, password changes and credential rotation, in the order given above.
7. **`.env.example` (owner):** on 19 Dec 2026 at 20:22 UTC a 64-character value appeared in `BOOTSTRAP_ADMIN_PASSWORD` in the working tree. It was not written by the agent, is not committed, and is kept out of every commit.
8. **S3 test target for P0-7:** unchanged (MinIO or similar needs owner approval).
