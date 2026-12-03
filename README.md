# Order tracker

A small shared app for entering and tracking orders, replacing the Excel sheet.

- **Backend:** FastAPI + SQLAlchemy (SQLite locally, Postgres on Neon in production)
- **Frontend:** React + Vite + Tailwind CSS v4 + shadcn/ui-style components
- **Features:** one login per person, quick entry form (customer autocomplete, defaults), filters
  (pending / due today / overdue / finished), search, edit, mark done, delete, export to Excel,
  list refreshes itself every 20 seconds so everyone sees new orders.

```
backend/    FastAPI app (app/), tests (tests/)
frontend/   React app (src/)
Dockerfile  builds both into one image for deployment
```

## Run it on your computer

You need Python 3.11+ and Node 20+.

**1. Settings**

```bash
cp .env.example .env        # in the project root; edit USERS if you like
```

**2. Backend** (terminal 1)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**3. Frontend** (terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and sign in with a user from `USERS` in `.env`
(`srikar` / `change-me` with the example file).

**Tests**

```bash
cd backend && pytest
```

## Deploy for free

1. **Database:** create a free project on [Neon](https://neon.tech), copy the connection string.
2. **Code:** push this folder to a GitHub repo (commit `frontend/package-lock.json` after your first `npm install`).
3. **App:** on [Render](https://render.com) create a *Web Service* from the repo, runtime **Docker**, instance type **Free**.
   Add these environment variables:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the Neon connection string |
   | `SECRET_KEY` | output of `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
   | `USERS` | `srikar:long-password,dad:another-long-password,...` (no commas inside passwords) |

   Do **not** set `APP_ENV=dev` in production. Configure the R2 variables below for reference uploads.
4. **Deployment checks:** set the Render HTTP health check path to `/api/ready` and enable deploy failure notifications
   in Render. The health check verifies database connectivity before Render considers the new instance ready.
   Render uses the same endpoint to check running instances, so the checks can keep the Neon compute awake.
5. **Check both dependencies:** use the following command on the deployed URL. It exits nonzero if either check fails,
   so it can also run as a post-deploy smoke check in your deployment process.

   ```bash
   python backend/scripts/check_deploy.py https://YOUR-APP.onrender.com
   ```

`/api/health` is a process check, `/api/ready` checks database connectivity, and `/api/preflight` checks both the database
and the R2 bucket. A failed R2 startup check appears in the logs and dashboard without blocking order entry.
The preflight checks connectivity and bucket access. Use a sample upload on an isolated environment to check writes.

## Settings reference

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./orders.db` | `postgresql://...` for Neon |
| `USERS` | none (dev: `admin:admin`) | `name:password` pairs, comma-separated |
| `SECRET_KEY` | none (dev: built-in) | signs login tokens |
| `APP_ENV` | unset | `dev` allows the dev defaults above |
| `APP_TIMEZONE` | `Asia/Kolkata` | decides what "due today" means |
| `TOKEN_DAYS` | `30` | how long a login lasts |
| `OBJECT_STORAGE_ENDPOINT` | none | Cloudflare R2 S3 endpoint |
| `OBJECT_STORAGE_ACCESS_KEY` | none | R2 access key ID |
| `OBJECT_STORAGE_SECRET_KEY` | none | R2 secret access key |
| `OBJECT_STORAGE_BUCKET` | none | R2 bucket name |
| `OBJECT_STORAGE_REGION` | `auto` | Set to `auto` for R2 |
| `PUBLIC_UPLOADS_URL` | none | Public R2 bucket URL, for example `https://pub-xxxx.r2.dev` |

## Capacity and cleanup

- The worklist and Trash load a page at a time. Use search and dates to find older orders. An Excel export can include up to
  5,000 matching orders. Export separate date ranges if there are more. Download needed reference files separately.
- **Storage** in the header shows the current database and configured bucket sizes when opened. Use **Refresh bucket** to take another reading.
  The Neon meter compares one database with the [1 GB Free project reference](https://neon.com/blog/neon-free-plan-1-gb-per-project).
  Neon has separate compute and data transfer allowances and tracks the whole project. Check the Neon dashboard for exact usage.
  Cloudflare R2's [Standard free allowance](https://developers.cloudflare.com/r2/pricing/) is **10 GB-month per month** across
  the account, plus separate request allowances. The bucket reading is a point-in-time snapshot that includes originals,
  thumbnails, and other objects. Scans stop at 10,000 objects and mark incomplete readings. Check Cloudflare for exact billing usage.
- Preview completed orders using their order date, export them, and move batches of up to 50 to Trash. This step is reversible.
  Permanent deletion from Trash queues the original and thumbnail objects for removal. If any removals are pending, retry them
  under **Storage**. Objects whose attachment records were already lost in older versions require separate review in Cloudflare.
- PostgreSQL can reuse space after deletion. The database size meter may stay level as freed space is reused rather than
  returned to the filesystem immediately.
- [Render Free web services](https://render.com/docs/free) sleep after 15 minutes of inactivity and can take about a minute to
  wake. Free services share 750 instance hours per workspace per month and have separate build and bandwidth allowances.
  Free web instances have [512 MB RAM and 0.1 CPU](https://render.com/articles/from-side-project-to-production-scaling-your-first-app).
  Local files are ephemeral, which is why deployed orders and uploads belong on Neon and R2. The Render dashboard shows usage,
  deployment events, and runtime restarts. See [Render health checks](https://render.com/docs/health-checks).

## Reference images

The database contains image metadata and the related order ID; image files live in a public Cloudflare R2 bucket.
Set the R2 S3 endpoint, access key, secret key, bucket, region (`auto`), and public bucket URL in the matching Render
environment variables. Uploads receive one-year immutable caching, and a 300 px WebP thumbnail is generated for the
dashboard. Full images load only after a user opens them.
