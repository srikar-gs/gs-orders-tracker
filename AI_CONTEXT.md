# GS Orders — AI Project Context

## Purpose

GS Orders is a small, shared order-tracking web application for a print business. It replaces a shared Excel workflow with a mobile-friendly dashboard where staff can create, edit, search, filter, complete, archive, restore, and export production orders. It is intended for a small trusted team, not as a public multi-tenant product.

The live app is deployed as one Docker service on Render. It serves both the React frontend and FastAPI backend. Production data lives in Neon Postgres; reference images live in Cloudflare R2.

## Repository map

```text
.
├── Dockerfile                  # Production two-stage build; React is served by FastAPI
├── server.py                   # Local FastAPI entry point; supports reload in development
├── README.md                   # Human-facing setup and deployment notes
├── AI_CONTEXT.md               # This file: context for coding agents
├── backend/
│   ├── app/
│   │   ├── main.py             # FastAPI routes, auth dependency, startup lifecycle
│   │   ├── models.py           # SQLAlchemy models and attachment URL property
│   │   ├── schemas.py          # Pydantic validation and response models
│   │   ├── db.py               # Engine/session setup and lightweight schema updates
│   │   ├── config.py           # Environment settings and timezone helpers
│   │   ├── storage.py          # S3-compatible Cloudflare R2 adapter
│   │   ├── security.py         # Signed session-token helpers
│   │   └── exporter.py         # Excel workbook generation
│   ├── tests/                  # Pytest API and pure-function coverage
│   └── scripts/migrate_local_uploads.py
├── frontend/
│   ├── src/App.jsx             # Top-level state, API loading, dashboard behaviour
│   ├── src/lib/api.js          # Browser API client
│   ├── src/components/         # Forms, table, login, dialogs, walkthrough
│   └── vite.config.js          # Dev proxy: /api -> localhost:8000
└── uploads/                    # Local image files; not the production image store
```

## Technology stack

| Area | Technology | Notes |
| --- | --- | --- |
| Browser UI | React 19, Vite 7 | SPA built into static files for production |
| Styling | Tailwind CSS 4, small shadcn-style local components, Radix Dialog | No external shadcn generator/runtime is needed |
| Icons/fonts | Lucide React, Figtree variable font | |
| API | FastAPI, Uvicorn | All API routes live below `/api` |
| Validation | Pydantic | Request/response shapes in `backend/app/schemas.py` |
| Database layer | SQLAlchemy 2 + psycopg 3 | SQLite locally; Postgres/Neon in production |
| File storage | boto3 against Cloudflare R2 (S3-compatible) | Images are not stored in Postgres or on Render disk |
| Excel export | openpyxl | `/api/orders/export` creates an `.xlsx` download |
| Session tokens | itsdangerous | Signed bearer token, stored in browser local storage |
| Tests | pytest + FastAPI TestClient/httpx | `backend/tests/` |
| Hosting | Render Docker Web Service | Free tier may sleep after inactivity |
| Database/storage host | Neon | Free-plan quota currently affects availability |

## What users can do

1. Choose an existing profile or create, rename, and delete a profile.
2. Create one order or queue up to 50 orders before saving them as a batch, capturing Date/ETA, Customer name/Product code, Brand/Product name, Print & Board dimensions (individual `cm`/`in` toggles), numeric quantity, print colours, UV, order type, priority, Prices/Address/Logos, and order notes.
3. Upload JPEG, PNG, WebP, or GIF reference images (10 MB maximum per uploaded file) and browse multi-file galleries in `AttachmentViewer`.
4. Track orders across `Pending`, `Working` (multi-select assignees + working notes), `Hold` (hold reason), `Done` (delivery date, delivered by, GS Code, delivery notes), and `All`, plus `Due today` / `Overdue` via the `...` overflow menu, with search, filters, sorting, pagination, month folding, and bulk status/delete actions.
5. Edit orders using the shared `OrderForm` with an Adobe-style Save/Discard/Cancel prompt on close, move orders to Trash, restore them, or permanently delete them.
6. Export filtered orders (including workflow & delivery fields) to Excel.
7. Maintain a team customer `Directory` (`contacts`) and searchable, paginated `Useful Info` reference notes/tables.

## Data model

### `profiles`

`id`, `name` (unique/case-insensitive in application logic), `created_at`.

Profiles provide attribution (`created_by`) and an easy profile-picker UI. They are not password-protected accounts.

### `orders`

Core business fields:

- `order_date`, `customer_name`, `brand`, `product_name`, `order_code`, `product_size`, `product_unit` (`cm`/`in`), `width_cm`, `height_cm`
- `uv` (boolean), `order_type` (`new` or `adjustment`), `adjustment_kind` (`reprint`, `modification`, or empty)
- `priority` (`low`, `medium`, `high`), `color` (`1 Col`, `2 Col`, `4 Col`, or empty), `quantity`
- `eta`, `prices_address_logos`, `details`
- `status` (`pending`, `working`, `hold`, `done`), `finished`, `finished_at`
- `assigned_to` (JSON list in `Text`), `working_notes`, `hold_reason`
- `delivery_date`, `delivered_by` (JSON list in `Text`), `delivery_notes`, `gs_code`
- `created_by`, `created_at`, `updated_at`

The legacy `price` column remains in the database model for compatibility but is no longer exposed in the API/UI and is always written as `0`.

### `order_attachments`

Stores attachment metadata only: `order_id`, original filename, full-image object key, thumbnail object key, content type, byte size, and creation time. The actual image bytes are written to Cloudflare R2. The API response includes stable public URLs based on `PUBLIC_UPLOADS_URL`; it does not expose presigned URLs.

### `deleted_orders`

A full copy of an order (including brand, workflow, and delivery fields) plus `original_order_id`, `deleted_by`, and `deleted_at`. Deleting an order moves it here; it is recoverable until permanently removed.

### `contacts`

Customer directory entries: `id`, `customer_name`, `phone`, `email`, `address`, `notes`, `created_by`, `created_at`, `updated_at`.

### `useful_info`

Rich-text and table reference entries: `id`, `title`, `content_html` (sanitized), `updated_by`, `created_at`, `updated_at`.

## Backend behaviour

### Startup and schema handling

`app.main.lifespan` runs on every API-server boot:

1. `Base.metadata.create_all(engine)` creates missing tables.
2. `apply_lightweight_migrations()` conditionally adds a small set of columns for old installations.
3. If `USERS` is set and no profiles exist, it seeds profile names from the comma-separated names in that variable.

This is deliberately lightweight and has no Alembic migration history. For schema changes beyond the existing safe additions, introduce real database migrations rather than extending the ad-hoc migration function indefinitely.

### Authentication and permissions

- The actual shipped UI uses a **profile picker**, not a password prompt.
- `POST /api/login` accepts only a profile name and returns a signed token.
- The token is stored in `localStorage` as `orders.token`; its username is stored as `orders.user`.
- Protected endpoints require `Authorization: Bearer <token>` and confirm that the profile still exists.
- `SECRET_KEY` signs tokens; `TOKEN_DAYS` (default 30) controls expiry.
- The `USERS` parser and `check_password` helper remain in the codebase, but the current `/api/login` route does not use passwords. README/.env comments mentioning passwords are older documentation and should not be treated as the current security design.

This is appropriate only for a trusted internal team. Anyone who can reach the site can create a profile and access orders. Do not describe it as secure user authentication without redesigning it.

### API inventory

Public health endpoint:

- `GET /api/health` — simple liveness response, no database query.

Profile/session endpoints:

- `GET /api/profiles`, `POST /api/profiles`
- `PATCH /api/profiles/{profile_id}`, `DELETE /api/profiles/{profile_id}`
- `POST /api/login`, `GET /api/me`

Order endpoints (authenticated unless stated otherwise):

- `GET /api/orders` — older non-paginated list (maximum 1,000).
- `GET /api/orders/page` — current dashboard source; default page size is 10, maximum is 100.
- `POST /api/orders`, `POST /api/orders/bulk` (maximum 50).
- `POST /api/orders/bulk-status`, `POST /api/orders/bulk-delete` — bulk workflow transitions & Trash archiving.
- `PATCH /api/orders/{order_id}`, `DELETE /api/orders/{order_id}`.
- `POST /api/orders/{order_id}/attachments` — multipart image upload.
- `GET /api/orders/export` — `.xlsx` download.
- `GET /api/customers`, `/api/brands`, `/api/products`, `/api/sizes` — recent, de-duplicated form suggestions.
- `GET /api/stats` — per-status (`pending`, `working`, `hold`, `done`, `all`), `due_today`, and `overdue` counts.
- `GET /api/contacts`, `POST /api/contacts`, `PATCH /api/contacts/{contact_id}`, `DELETE /api/contacts/{contact_id}`.
- `GET /api/useful-info`, `POST /api/useful-info`, `PATCH /api/useful-info/{item_id}`, `DELETE /api/useful-info/{item_id}`.
- `GET /api/trash`, `POST /api/trash/{trash_id}/restore`.
- `DELETE /api/trash/{trash_id}`, `DELETE /api/trash`.
- `GET /api/preflight` — checks both database and object-storage availability; returns 503 if either is unavailable.

### Query rules

- Time-sensitive statuses use `APP_TIMEZONE`, default `Asia/Kolkata`.
- Active worklist statuses are `pending`, `working`, and `hold` (`finished = false`); `done` marks `finished = true` and records `delivery_date`; `due_today` and `overdue` filter open orders by ETA.
- `gs_code` is excluded from search when filtering `pending`, `working`, `hold`, `due_today`, or `overdue`, and searchable in `done`/`all`.
- Default order sequence is unfinished first, then most recent order date/ID. Finished orders sort by newest completion.
- Dashboard filtering supports search, customer/brand/product/size matching, order type, quantity range, dates, ETA range, and allowed sort fields.

### Storage behaviour

`storage.py` creates an S3-compatible boto3 client using Cloudflare R2 credentials. Object GETs never pass through FastAPI: each URL is `PUBLIC_UPLOADS_URL + "/" + object_key`. Both full uploads and generated 300 px WebP thumbnails are stored with `Cache-Control: public, max-age=31536000, immutable`. `verify_bucket()` performs a `head_bucket` call for the readiness check.

## Frontend behaviour

### Application structure

- `main.jsx` renders React with `StrictMode`.
- `App.jsx` manages the active workspace (`Worklist`, `Directory`, `Useful Info`), token/profile state, 60 s visibility-aware polling, bulk selection, and status/trash dialogs.
- `lib/api.js` centralizes `fetch`, bearer headers, JSON errors, session clearing after a 401, attachments, contacts, useful info, and Excel downloads.
- `OrderForm.jsx` handles both creation (with multi-order queue) and editing inside `OrderDetailDialog.jsx`, including individual `cm`/`in` toggles, numeric quantity, bold entry inputs, zero placeholders, and dirty tracking.
- `OrdersTable.jsx` renders desktop table and mobile card layouts with tab-specific status columns, single-thumbnail `+N` counters, month folding, shimmer skeletons, and progress feedback.
- `StatusActionDialogs.jsx`, `AttachmentViewer.jsx`, `ContactsDirectory.jsx`, `UsefulInfo.jsx`, `TrashDialog.jsx`, `ConfirmDialog.jsx`, and `WalkthroughDialog.jsx` cover workflow transitions, multi-file viewing, directory management, reference notes/tables, recovery, and onboarding.

### Refresh and transfer warning

`App.jsx` declares `REFRESH_MS = 60_000`. Only a visible dashboard polls; hidden tabs stop their timer and refresh when they become visible again.

The app uses stable, cacheable public R2 URLs. The table requests only 300 px WebP thumbnails; a full image is requested only after the user opens it. This replaces the former presigned-URL/20-second-poll behaviour that caused disproportionate transfer use.

Do not remove automatic refreshing without considering the small-team requirement that new orders become visible quickly on other screens.

## Configuration

Copy `.env.example` to `.env` for local use. `.env` is intentionally ignored by Git.

| Variable | Required in production | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon Postgres connection string. `postgres://`/`postgresql://` is normalized to psycopg SQLAlchemy format. |
| `SECRET_KEY` | Yes | Long random secret used to sign session tokens. |
| `APP_ENV` | No | Set to `dev` only locally; enables development default secret. Do not set it in production. |
| `USERS` | Optional/currently seed-only | Comma-separated `name:password` entries; current UI only uses the names to seed profiles. |
| `APP_TIMEZONE` | No | Defaults to `Asia/Kolkata`; affects date/status calculations. |
| `TOKEN_DAYS` | No | Session lifetime in days; defaults to 30. |
| `FRONTEND_DIST` | No | Production static asset directory; Docker sets `/app/frontend_dist`. |
| `OBJECT_STORAGE_ENDPOINT` | Yes for images | Cloudflare R2 S3 endpoint. |
| `OBJECT_STORAGE_ACCESS_KEY` | Yes for images | R2 access key ID. |
| `OBJECT_STORAGE_SECRET_KEY` | Yes for images | R2 secret access key. |
| `OBJECT_STORAGE_BUCKET` | Yes for images | R2 bucket name. |
| `OBJECT_STORAGE_REGION` | Yes for images | `auto` for R2. |
| `PUBLIC_UPLOADS_URL` | Yes for images | Public bucket URL, with no trailing slash required. |

Never commit real connection strings, storage keys, or `SECRET_KEY` values. `TODO.txt` currently contains a secret-looking value; treat it as exposed and rotate the production `SECRET_KEY` in Render/Neon if it has ever been used.

## Local development and verification

Requirements: Python 3.11+ and Node 20+ (the Docker build uses Node 22 and Python 3.12).

```powershell
# Backend
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Frontend, separate terminal
cd frontend
npm install
npm run dev

# Tests
cd backend
pytest
```

Vite serves the frontend on port 5173 and proxies `/api` to the backend on port 8000. Tests set a temporary SQLite database and known profiles before importing the app, so they do not touch a real Neon database.

## Production deployment

The root `Dockerfile` is a two-stage build:

1. Build Vite assets in `node:22-alpine` with `npm ci` and `npm run build`.
2. Install Python dependencies in `python:3.12-slim`, copy `backend/app`, then copy the Vite `dist` folder as `/app/frontend_dist`.
3. Run `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`. Render injects `PORT`.

FastAPI mounts the built frontend at `/` only when `FRONTEND_DIST` exists. In local backend-only operation it instead returns a small API status object at `/`.

Current hosting is Render Free + Neon Free. Render can cold-start after roughly 15 minutes of inactivity. More importantly, the Neon project previously refused database connections because its plan quota was exceeded; this makes FastAPI startup fail because the lifespan function needs the database. Restore capacity (quota reset/upgrade/new project and updated `DATABASE_URL`) before expecting the Render app to recover.

## Change guidelines for future agents

1. Preserve data: an order deletion is expected to archive to Trash. Do not bypass the archive flow unless the request explicitly calls for irreversible deletion.
2. Keep all server-side dates timezone-aware through `today_local()`/`APP_TIMEZONE`; avoid the browser timezone for status logic.
3. Validate both frontend build and backend tests after code changes. The Docker build is the production integration check.
4. Avoid putting secrets in source, `TODO.txt`, documentation, logs, screenshots, or commits.
5. Do not assume `USERS` means password authentication; read `LoginPage.jsx` and `/api/login` first.
6. Treat image/list refresh work as a cost-sensitive area. Test using multiple open dashboards and orders with attachments.
7. Existing working-tree changes may be user work. At the time this document was added, `TODO.txt` was modified and `server.py` was untracked; do not overwrite or delete them without confirmation.

## Known gaps / next likely work

- Fix the excessive network-transfer pattern from 20-second polling plus changing image URLs.
- Restore/replace Neon capacity so production can boot again.
- Move schema evolution to Alembic before more database changes accumulate.
- Decide whether profiles should stay as a trust-based picker or become actual password-backed accounts.
- Add an automated backup/export strategy for production data.
- Review the small `TODO.txt` feature list (logo, real-device/mobile feedback, backups, and related UI ideas) before treating it as a committed roadmap.
