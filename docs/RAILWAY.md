# Railway Deployment

## Create the services

1. In Railway, create a project from the `comwanga/mazingiraops` GitHub repository.
2. Select `main` as the production branch and enable automatic deployments.
3. Create three services:
   - **api**: connects to the repository. `railway.json` builds `infrastructure/Dockerfile.api`, applies migrations and reference seed data in Railway's pre-deploy phase, starts the API on its assigned `PORT`, and checks `/health/ready` before promotion. Leave dashboard build/deploy command overrides empty so the checked-in configuration remains authoritative.
   - **web**: connects to the repository. Set its config-file path to `infrastructure/railway.web.json`. Add `API_INTERNAL_URL` as a runtime variable pointing to the API service's Railway private-network origin (for example `http://${{api.RAILWAY_PRIVATE_DOMAIN}}:4000`; replace `api` if the service has a different name or port). The Next.js server proxies browser requests through the web origin.
   - **PostgreSQL**: add a Postgres service to the same Railway project.
   - **Redis** (optional): add Railway's Redis service and set the api service's `REDIS_URL` to `${{Redis.REDIS_URL}}`. Redis supports cache and distributed throttling only; PostgreSQL remains authoritative and the API continues without Redis.
4. Add the variables listed below to the api service.
5. Generate a public domain for the web service. An API public domain is optional because web-to-API traffic uses Railway private networking.
6. Add an S3-compatible object-storage service and wire the `S3_*` variables below. Production refuses to start without S3 configuration so evidence is never silently written to the ephemeral container filesystem.

## Required variables (api service)

```text
APP_ENV=production
DATABASE_URL=${{Postgres.DATABASE_URL}}
PUBLIC_BASE_URL=https://${{web.RAILWAY_PUBLIC_DOMAIN}}
SECURE_COOKIES=true
S3_BUCKET=<your S3 bucket>
S3_ACCESS_KEY_ID=<your S3 access key id>
S3_SECRET_ACCESS_KEY=<your S3 secret access key>
S3_REGION=<your bucket region>
OWNER_SETUP_TOKEN=<a separate random one-time token of at least 32 characters>
BOOTSTRAP_ADMIN_EMAIL=<initial system administrator email>
BOOTSTRAP_ADMIN_PASSWORD=<temporary password of at least 12 characters>
BOOTSTRAP_ADMIN_NAME=<administrator display name; optional>
```

Optional Redis tuning variables are `REDIS_CONNECT_TIMEOUT_MS` (default `2000`) and
`DASHBOARD_CACHE_TTL_SECONDS` (default `120`, maximum `300`). Do not expose a Redis
public domain: use Railway's generated private connection URL. If Redis is omitted or
temporarily unavailable, dashboard reads fall back to PostgreSQL and login throttling
falls back to the bounded per-instance limiter. `/health/ready` reports Redis separately
without making optional Redis downtime fail readiness.

```text
REDIS_URL=${{Redis.REDIS_URL}}
```

`PUBLIC_BASE_URL` must be the public **web** origin because attendance QR codes link to the web app's `/check-in/{token}` screen. It is required and must use HTTPS in production. If the web service is not named `web`, update the Railway variable reference accordingly. For a custom domain use:

```text
PUBLIC_BASE_URL=https://your-approved-domain.example.go.ke
```

The S3 credential must allow at least `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` and `s3:ListBucket` on the bucket. `s3:ListBucket` is required by both evidence reconciliation and the `/health/ready` storage probe, so a credential that only allows object operations will keep the deployment unhealthy.

`NEXT_PUBLIC_API_URL` remains supported for older deployments, but `API_INTERNAL_URL` is preferred because the runtime Next.js route handler proxies browser requests over Railway private networking. `API_INTERNAL_URL` must be configured on the **web** service; bootstrap administrator variables belong only on the **api** service.

> Railway has deprecated legacy Config as Code (`railway.json`) for removal on 1 December 2026. These files remain supported for the current deployment, but the project must migrate the two service definitions to Railway Infrastructure as Code before that date.

## First-time setup

When `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` are present on the api service, startup creates the first system administrator if none exists. If a matching administrator predates this mechanism, it is reconciled once and existing sessions are revoked. The password is temporary: the first successful sign-in is restricted to `/account/password` until it is replaced. An `AUTH.BOOTSTRAP_ENV` audit marker prevents every later deployment from resetting the changed password. After the password is changed, remove both bootstrap variables and redeploy so the temporary secret is no longer retained in Railway.

The interactive `/setup` flow using `OWNER_SETUP_TOKEN` remains available as an alternative when bootstrap administrator credentials are omitted. Do not configure both mechanisms for a new environment. Remove `OWNER_SETUP_TOKEN` after interactive setup completes.

Visitors use `/register` to request access. They cannot sign in until an authorized reviewer approves them under **User access** and explicitly selects the role and scope. New accounts must change their password on first sign-in.

## Optional email variables

Leave reminders remain safely queued when SMTP is not configured.

```text
SMTP_HOST=<approved SMTP host>
SMTP_PORT=587
SMTP_USERNAME=<SMTP username>
SMTP_PASSWORD=<SMTP password>
SMTP_FROM=<approved sender address>
```

## Hosted AI drafting (off; do not enable without approval)

Hosted AI narrative drafting is disabled and must stay disabled. Do not set `AI_ENABLED` or `AI_API_KEY` on any Railway service. Enabling it sends report facts to a third-party model provider. That needs the owner's approval of the provider, its data terms and the payload below (`docs/IMPLEMENTATION_PLAN.md`). The report narrative is always available without it: the application produces a deterministic narrative locally, and the signer can edit it before finalising.

AI is off unless `AI_ENABLED` is exactly `true` or `1` **and** `AI_API_KEY` is non-empty. While it is off, the application makes no request to any model provider; automated tests check this with a key present. If either variable is already set on the api service, remove it (and revoke the key at the provider) as an owner action.

If the owner approves a provider, the only data sent is one JSON object:

| Field | Content |
| --- | --- |
| `period` | Report start and end dates |
| `attendanceTotals` | Count per attendance status (`PRESENT`, `LATE`, `ABSENT`, `OFF_DUTY`, `LEAVE`, `SICK_OFF`, `OFFICIAL_DUTY`); any count from 1 to 4 is sent as `"<5"` |
| `approvedWork[]` | For each work log in the period that is **approved** at the time of the request: `date`, `numberOfTrips`, `staffCount`, `completionStatus` |

It also carries the fixed system prompt and the model settings (`model`, `temperature`, `max_tokens`). Nothing else is sent: no names, employee numbers, phones, ward or record identifiers, attendance rows, absence or medical data, submitted (unreviewed) work, activity, location, areas or roads, descriptions, challenges, vehicle ids or evidence. AI output is a draft that must be reviewed before finalisation. If the provider fails, the deterministic narrative is used.

## Backup and object-storage lifecycle

- Configure Railway PostgreSQL backups before entering real staff data, or run `pnpm backup` on a schedule (see `docs/OPERATIONS.md`).
- Evidence objects live in the S3 bucket, not on the container filesystem. The database references them by key, so database and object-store backups must stay aligned.
- For S3, enable server-side encryption and a lifecycle rule that moves objects older than 365 days to a cost-optimised storage class. Do not expire objects automatically.
- Run the synthetic recovery drill quarterly: `DATABASE_URL=<scratch-db-url> pnpm recovery-drill` (see `docs/OPERATIONS.md`).

## First deployment checks

1. Open `/health/ready` on the api domain and confirm `{"status":"ready"}`.
2. Open the web domain and confirm it loads and reaches the API (sign-in page renders).
3. Sign in with the temporary bootstrap administrator credentials and confirm immediate redirection to `/account/password` (or complete the alternative `/setup` flow).
4. Generate an attendance QR and verify that its link uses the Railway or custom HTTPS domain.
5. Upload and download a synthetic medical document, redeploy, and confirm the file remains available from S3.
