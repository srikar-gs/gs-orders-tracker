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

   Do **not** set `APP_ENV` in production. The app refuses to start without `USERS` and `SECRET_KEY`.
4. **Keep it awake:** Render's free plan sleeps after 15 minutes without traffic (first load after that takes ~30 s).
   Add a free [UptimeRobot](https://uptimerobot.com) monitor for `https://YOUR-APP.onrender.com/api/health` every 5 minutes,
   or switch the instance to the paid always-on plan.

The database lives on Neon, so redeploys and restarts never lose orders.

## Settings reference

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./orders.db` | `postgresql://...` for Neon |
| `USERS` | none (dev: `admin:admin`) | `name:password` pairs, comma-separated |
| `SECRET_KEY` | none (dev: built-in) | signs login tokens |
| `APP_ENV` | unset | `dev` allows the dev defaults above |
| `APP_TIMEZONE` | `Asia/Kolkata` | decides what "due today" means |
| `TOKEN_DAYS` | `30` | how long a login lasts |

## Known limits (fine for 5-6 people, worth knowing)

- Tables are created automatically on first start. If you add or change columns later, add
  [Alembic](https://alembic.sqlalchemy.org) migrations first.
- Passwords live in the `USERS` environment variable, not in the database. Use long ones; there is no lockout after wrong guesses.
- Orders are fetched in full (up to 300 per view); use search for older ones.
- The "Price" field is stored as entered. Whether it means per piece or total is up to your team; a total column is a one-line addition.

## Phase 2 notes: attachments

Store files in object storage (for example Cloudflare R2), not in the database or on the app server's disk. Keep a small
`attachments` table (order id, file key, size, uploaded at), upload straight from the browser with a presigned URL,
compress images before uploading, and give each file a delete button.
