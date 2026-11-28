# Deploying CreditGate

Three free pieces, none needing a payment card:

| Piece | Where | Why |
|---|---|---|
| Postgres | [Neon](https://neon.tech) | Free managed Postgres 16 |
| API | Hugging Face Space (Docker) | 16 GB RAM; the API holds an 8,000-applicant dataset in memory (~575 MB measured), which 512 MB free tiers cannot |
| Frontend | [Vercel](https://vercel.com) | Native Next.js hosting |

The Space's image clones this public repo at build time, so **GitHub is the single source of truth** for code, `data/raw` and `data/models`.

## 0. Push the code to `main`

The Space builds from `main`. (`test` and `main` were at the same commit when this was prepared.)

```powershell
cd C:\Dev\Codessaince
git switch main                 # uncommitted changes come along
git status                      # sanity check: no .env, no data/features
git add .gitignore .gitattributes README.md DEPLOY.md requirements-api.txt deploy alembic src data/raw data/models creditgate-frontend
git commit -m "Prepare hosted deployment"
git push origin main
```

Make sure the GitHub repo is **public** (Settings -> General -> Danger zone -> Change visibility).

## 1. Database (Neon)

1. Create a project (a US East AWS region is a good default, since Hugging Face Spaces typically run in the US/EU).
2. Dashboard -> **Connect**. You need **two** strings for the same database:
   - **Pooled** (the host contains `-pooler`; Connection pooling toggle **on**) -> used for normal app traffic as `DATABASE_URL`.
   - **Direct** (no `-pooler`; toggle **off**) -> used for schema migrations as `DATABASE_URL_UNPOOLED`. Neon advises running migrations over a direct connection, because DDL over the pooler can fail in ways that never mention pooling.
3. They look like `postgresql://user:pass@ep-xxxx[-pooler].region.aws.neon.tech/neondb?sslmode=require`. Use them as-is: the app rewrites the scheme to `postgresql+psycopg2://` itself. (If you set only `DATABASE_URL`, migrations simply use it too.)

## 2. API (Hugging Face Space)

1. huggingface.co -> **New Space** -> SDK **Docker** -> Blank template -> **Public**.
2. In the Space's **Files** tab, upload [`deploy/hf-space/Dockerfile`](deploy/hf-space/Dockerfile) and [`deploy/hf-space/README.md`](deploy/hf-space/README.md) at the repo root of the Space (replace the default README; its YAML header sets the Docker port).
3. **Settings -> Variables and secrets**:

   | Name | Type | Value |
   |---|---|---|
   | `DATABASE_URL` | Secret | the Neon **pooled** string from step 1 |
   | `DATABASE_URL_UNPOOLED` | Secret | the Neon **direct** string from step 1 (used by Alembic) |
   | `GEMINI_API_KEY` | Secret | your Google AI Studio key (optional; without it the plain-English summary is simply omitted) |
   | `GEMINI_MAX_PER_HOUR` | Variable | `30` |
   | `GEMINI_MAX_PER_DAY` | Variable | `200` |

4. The Space builds (a few minutes), then runs `deploy/start.sh`: migrate -> seed (idempotent) -> start. Boot takes about a minute more, because the dataset is built before the port opens.
5. Check `https://<user>-<space>.hf.space/health` returns `{"status":"ok"}`, and `/api-reference` loads.

Also set a **quota / spend cap on the Gemini key** in Google AI Studio. The in-app cap (and the cache, which makes repeated polls of one decision cost a single call) limits the damage, but the key-level cap is the hard backstop.

**Shipping new code later:** push to GitHub, then Space -> Settings -> **Factory rebuild**. A plain restart reuses the cached clone and will *not* pick up new commits.

## 3. Frontend (Vercel)

1. **Add New -> Project**, import the GitHub repo.
2. **Root Directory:** `creditgate-frontend`. Framework: Next.js (auto-detected).
3. **Environment variable:** `NEXT_PUBLIC_API_BASE_URL` = `https://<user>-<space>.hf.space` (no trailing slash).
4. Deploy. (`pnpm-lock.yaml` was regenerated so Vercel's frozen-lockfile install passes.)

## 4. Keep the demo awake

Free Spaces sleep after a long idle period (about 48 hours) and need ~1-2 minutes to wake. Add a free [UptimeRobot](https://uptimerobot.com) HTTP monitor on `https://<user>-<space>.hf.space/health` at a 5-minute interval, so a reviewer never hits a cold start. If someone does hit one, the first requests fail until the dataset finishes building.

## 5. Verify, then link it

- Open the Vercel URL, pick a role, submit an application, and watch the decision resolve.
- In Rule engine, change a threshold, re-run the application and check the before/after comparison.
- Add the live URLs to the top of `README.md`, commit and push.

## Known trade-offs of a public demo

- **Open write endpoints.** There is no real auth, so anyone with the URL can edit rules (`PATCH /rules/...`) or submit applications. That is by design for an MVP demo, but a stray edit can make the demo behave oddly. To reset to a clean state, run this in Neon's SQL editor, then restart the Space (the seeds re-run on boot):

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
| Space stuck on "Starting" for a few minutes | Normal on first boot: image build, then ~1 min dataset preload |
| `DATABASE_URL must be set` in logs | Secret missing or misnamed |
| Migration errors mentioning prepared statements or `search_path` | `DATABASE_URL_UNPOOLED` is missing or is the `-pooler` string |
| `could not translate host name` / SSL errors | Wrong Neon string; keep `?sslmode=require` and copy it again from Connect |
| Frontend shows network errors right after a Space wake | Dataset still building; retry in a minute |
| CORS errors | The API allows all origins; check `NEXT_PUBLIC_API_BASE_URL` has no trailing slash and uses `https://` |
