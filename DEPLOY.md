# Deploying CreditGate

| Piece | Where | Why |
|---|---|---|
| Postgres | [Neon](https://neon.com) | Managed Postgres 16, free plan |
| API | Google Cloud Run (container) | The API holds an 8,000-applicant dataset in memory (~500 MB measured), so it needs more than a 512 MB free host |
| Frontend | [Vercel](https://vercel.com) | Native Next.js hosting |

The API image is built from the root [`Dockerfile`](Dockerfile) with Cloud Build, straight from this repo, so the deployed code, `data/raw` and `data/models` are exactly what is committed.

## 0. Push the code to `main`

```powershell
cd C:\Dev\Codessaince
git switch main
git status                      # sanity check: no .env, no data/features
git add .gitignore .gitattributes .dockerignore Dockerfile README.md DEPLOY.md requirements-api.txt deploy alembic src data/raw data/models creditgate-frontend
git commit -m "Prepare Cloud Run deployment"
git push origin main
```

The GitHub repo must be **public** if you want to link it from the Blume form.

## 1. Database (Neon)

In the Neon console -> **Connect** (branch `production`, database `neondb`), copy two strings for the same database:

- **Pooled** (host contains `-pooler`; Connection pooling **on**) -> `DATABASE_URL`, used for normal app traffic.
- **Direct** (no `-pooler`; Connection pooling **off**) -> `DATABASE_URL_UNPOOLED`, used for schema migrations. Neon advises running migrations over a direct connection, because DDL over the pooler can fail in ways that never mention pooling.

Use them as-is (they end in `?sslmode=require&channel_binding=require`); the app rewrites the scheme to `postgresql+psycopg2://` itself. If only `DATABASE_URL` is set, migrations use it too.

## 2. API (Google Cloud Run), from Cloud Shell

Open [Cloud Shell](https://shell.cloud.google.com) (no installs needed) and pick your project.

```bash
gcloud config set project <PROJECT_ID>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
```

Store the secrets in Secret Manager. `read -s` keeps them out of your shell history:

```bash
read -s -p "Neon POOLED url: " V; printf '%s' "$V" | gcloud secrets create creditgate-database-url --data-file=-; echo
read -s -p "Neon DIRECT url: " V; printf '%s' "$V" | gcloud secrets create creditgate-database-url-unpooled --data-file=-; echo
read -s -p "Gemini API key: " V; printf '%s' "$V" | gcloud secrets create creditgate-gemini-key --data-file=-; echo

PN=$(gcloud projects describe "$(gcloud config get-value project)" --format='value(projectNumber)')
for s in creditgate-database-url creditgate-database-url-unpooled creditgate-gemini-key; do
  gcloud secrets add-iam-policy-binding $s \
    --member="serviceAccount:${PN}-compute@developer.gserviceaccount.com" \
    --role=roles/secretmanager.secretAccessor
done
```

Deploy. Use a region near Neon's `us-east-1` (N. Virginia): the API makes many small queries per request, so API-to-database latency matters more than API-to-browser latency.

```bash
git clone https://github.com/Xx-D3V-xX/Codessaince.git && cd Codessaince
gcloud run deploy creditgate-api --source . --region us-east4 \
  --allow-unauthenticated \
  --memory 2Gi --cpu 2 --cpu-boost \
  --min-instances 1 --max-instances 2 --timeout 300 \
  --set-secrets DATABASE_URL=creditgate-database-url:latest,DATABASE_URL_UNPOOLED=creditgate-database-url-unpooled:latest,GEMINI_API_KEY=creditgate-gemini-key:latest \
  --set-env-vars GEMINI_MAX_PER_HOUR=30,GEMINI_MAX_PER_DAY=200
```

`deploy/start.sh` runs migrations, seeds (idempotent), then serves; the first boot takes about a minute because the dataset is built before the port opens. `--min-instances 1` keeps one instance warm so a reviewer never hits that cold start; `--max-instances 2` caps your spend if the public URL gets hammered. Check:

```bash
curl "$(gcloud run services describe creditgate-api --region us-east4 --format='value(status.url)')/health"
```

Also set a **quota / spend cap on the Gemini key** in Google AI Studio. The in-app cache and cap limit the damage, but a key-level cap is the hard backstop.

**Shipping new code:** push to GitHub, then in Cloud Shell `cd Codessaince && git pull && gcloud run deploy creditgate-api --source . --region us-east4` (the other settings are kept).

**Turning it off when you don't need it:**

```bash
gcloud run services update creditgate-api --region us-east4 --min-instances 0   # scale to zero, keeps the service (next visit cold-starts ~1 min)
gcloud run services delete creditgate-api --region us-east4                     # removes it entirely
```

## 3. Frontend (Vercel)

1. **Add New -> Project**, import the GitHub repo.
2. **Root Directory:** `creditgate-frontend`. Framework: Next.js (auto-detected).
3. **Environment variable:** `NEXT_PUBLIC_API_BASE_URL` = the Cloud Run URL (no trailing slash).
4. Deploy. (`pnpm-lock.yaml` was regenerated so Vercel's frozen-lockfile install passes.)

## 4. Verify, then link it

- Open the Vercel URL, pick a role, submit an application, and watch the decision resolve.
- In Rule engine, change a threshold, re-run the application and check the before/after comparison.
- Add the live URLs to the top of `README.md`, commit and push.

## Known trade-offs of a public demo

- **Open write endpoints.** There is no real auth, so anyone with the URL can edit rules (`PATCH /rules/...`) or submit applications. That is by design for an MVP demo, but a stray edit can make the demo behave oddly. To reset to a clean state, run this in Neon's SQL editor, then redeploy or restart the service (the seeds re-run on boot):

  ```sql
  TRUNCATE applications, rules, decisions, exceptions, audit_log,
           eligibility_multipliers, pricing_bands, recalibration_offsets,
           weighted_scoring_config RESTART IDENTITY CASCADE;
  ```

- **Public docs page.** `/docs` lists the *local dev* database credentials (`creditgate` / `creditgate`) used by `docker-compose.yml`. They are not the Neon credentials, but you may want to trim that section.
- **Log noise.** The dataset build prints one line per applicant (8,000 lines per boot).

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Deploy fails at "container failed to start and listen on the port" | Boot (migrations + dataset build) exceeded the startup timeout; check the revision logs, and add `--timeout 300` / more CPU |
| `DATABASE_URL must be set` in logs | Secret not attached; re-check `--set-secrets` |
| Permission denied reading a secret | The `secretAccessor` binding for the compute service account is missing (see above) |
| Migration errors mentioning prepared statements or `search_path` | `DATABASE_URL_UNPOOLED` is missing or is the `-pooler` string |
| SSL / host errors | Wrong Neon string; keep the query string and copy it again from Connect |
| Frontend shows network errors | `NEXT_PUBLIC_API_BASE_URL` wrong (needs `https://`, no trailing slash), or the service is scaled to zero and still booting |
