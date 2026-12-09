# Repository Guidelines

## Project Structure & Module Organization

`backend/app/` contains the FastAPI application: configuration, database models,
Pydantic schemas, API routes, security, Excel export, and image storage. Keep
backend tests in `backend/tests/`; use `test_pure.py` for isolated unit tests and
`test_api.py` for endpoint behavior. Utility scripts belong in `backend/scripts/`.

`frontend/src/` is the React/Vite client. Place page-level coordination in
`App.jsx`, reusable feature components in `src/components/`, shared UI primitives
in `src/components/ui/`, and browser/API helpers in `src/lib/`. Static files live
under `frontend/public/`. The root `Dockerfile` builds the frontend and serves it
from FastAPI in production.

## Build, Test, and Development Commands

From the repository root, copy `.env.example` to `.env` and set local values.

```bash
cd backend
python -m venv .venv
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
pytest

cd ../frontend
npm install
npm run dev       # Vite development server
npm run build     # production bundle
```

Use `npm ci` when reproducing the lockfile-based production install. Python 3.11+
and Node 20+ are required.

## Coding Style & Naming Conventions

Follow the surrounding code. Python uses four-space indentation, `snake_case`
functions and modules, PascalCase classes, type-friendly FastAPI/Pydantic models,
and focused helpers. React uses two-space indentation, PascalCase component files
and components (for example, `OrdersTable.jsx`), camelCase variables/hooks, and
Tailwind utility classes. Prefer the configured `@/` alias for frontend imports.
No standalone formatter or linter is configured; keep changes consistent with
nearby files.

## Testing Guidelines

Write pytest tests named `test_<behavior>` in `backend/tests/`. Add API coverage
for route, validation, authorization, and storage changes; add pure tests for
configuration, security, and export logic. Run `cd backend && pytest` before
submitting. There is no stated coverage threshold, so cover changed behavior and
important failure paths.

## Commit & Pull Request Guidelines

Recent history uses concise imperative subjects, such as `Improve order entry and
pagination` and `Add Neon Object Storage for order images`. Keep commits scoped
and describe the user-visible intent. Pull requests should summarize behavior,
list validation performed, link related issues when available, and include
screenshots for frontend changes. Never commit `.env`, credentials, database URLs,
or object-storage keys.

## Change Scope & Stability Rules

- Preserve all existing functionality and the current UI design, look, and feel.
- Change only what is explicitly requested in the user's prompt; avoid unrequested refactors or UI/behavior alterations.
- Enhance carefully without introducing regressions or breaking existing workflows.
