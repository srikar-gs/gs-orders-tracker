# GS Orders — Enhancement Implementation Plan (Updated v2)

> **Stability & Visual Preservation Guarantee (per `AGENTS.md`)**
> All existing workflows (single & batch order creation up to 50, Cloudflare R2 uploads + 300 px WebP thumbnails, Trash archiving & recovery, Excel export, profile picker, `APP_TIMEZONE` date math, and the Graphic Solutions navy/cyan/sky look & feel) remain intact. No regressions or unrequested refactors will be introduced.

Reference presentation: `docs/GS_Orders_Enhancement_Plan.pptx` *(Note: where the finalized overrides below differ from PPT slides 3, 5, 8, or 10, this updated plan wins.)*

---

## 1. Confirmed Decisions & Finalized Spec Overrides

- **Item 6 → Option A**: Store `product_unit` (`'cm' | 'in'`, default `'cm'`) losslessly alongside `width_cm` and `height_cm`, and format `product_size` with lowercase units (`9 × 5.4 cm` / `3.5 × 2.1 in`).
- **Item 13 → As Proposed**: Keep the explicit **Save changes** button inside edit mode *and* show the Adobe-style `"Save changes before closing? (Yes / No / Cancel)"` dialog whenever closing (`X`, Escape, backdrop click, or `← Back to details`) with unsaved edits.
- **Override 1 — Form Layout (replaces Item 1)**:
  - Exact top row order:
    1. `Date` | `ETA`
    2. `Customer name` | `Product code`
    3. `Brand` | `Product name` (half width each on ONE row; no full-width Brand or Product name row)
  - Brand autocomplete (`GET /api/brands`) and bold entry styling (Item 2) stay.
- **Override 2 — S.No Without `#`**:
  - On the dashboard table and mobile cards, show S.No as just the number (`"1"`, not `"#1"`) inside its badge.
- **Override 3 — Working Status: Multiple Assignees + Notes**:
  - `"Who is working on it?"` dialog allows **multiple assignees**: displays all profiles from `GET /api/profiles` as multi-select toggle chips, plus an **`+ Add person`** input that creates a new profile (`POST /api/profiles`) and selects it. Requires at least one person.
  - Includes an optional **`Working notes`** textarea in the same dialog.
  - Data: `assigned_to` is `Text` storing a JSON list of plain-text name snapshots (API exposes `list[str]`), plus `working_notes` (`Text`, default `""`), on both `Order` and `DeletedOrder` (no foreign keys so renaming/deleting profiles never alters old orders).
  - `Working` tab columns & mobile cards show **Assigned to** (one chip per person, wraps) and **Working notes** (full text, no truncation). Reopening the dialog pre-fills existing values.
- **Override 4 — Done Status: Delivery By + Notes**:
  - `Done` dialog fields: **Delivery date** (default today, editable), **Delivered by** (same multi-select profile chip picker + `+ Add person` as Working), **GS Code** (optional, alphanumeric), and **Delivery notes** (optional textarea).
  - Data: `delivered_by` (`Text`, JSON list, API exposes `list[str]`) and `delivery_notes` (`Text`, default `""`) on both `Order` and `DeletedOrder`.
  - `Done` tab columns & mobile cards show **Delivery date**, **Delivered by** (chips), **GS Code**, and **Delivery notes** (full text, no truncation).
- **Override 5 — Date Chip Size**:
  - Modest size bump for the Date chip in table rows & mobile cards: ~`text-sm` (`14px`) `font-semibold` with slightly more padding, keeping it smaller than `Customer name` (`16px` bold).
- **Override 6 — Edit Panel Follows Main Form**:
  - `OrderDetailDialog` edit mode must render the exact same `OrderForm` component with `initial` values (no separate field markup).
  - Edit mode automatically inherits: `Customer | Product code`, `Brand | Product name`, compact `Sizes` strip (`Print` + `Board` rows with individual `cm|in` toggles and `product_unit` loaded back accurately), numeric `Quantity` (loading legacy quantities outside the old dropdown seamlessly), compact `UV`/`Type` toggles with unified color, `Prices / Address / Logos`, `Order notes`, zero placeholders, `"Product code"` label, and bold styling — alongside existing attachment management and the Adobe-style close prompt.

---

## 2. Database & Backend Architecture Changes (Phase 1)

### 2.1 Schema Updates (`backend/app/models.py` & `backend/app/db.py`)

Add columns to both `Order` and `DeletedOrder` (preserving every field on Trash archive & restore) and register safe additions in `apply_lightweight_migrations()`:

| Column | Type | Purpose |
| --- | --- | --- |
| `brand` | `String(150)`, default `""` | Brand name (indexed on `orders` for search) |
| `product_unit` | `String(4)`, nullable, default `"cm"` | Print unit (`'cm'` / `'in'`) |
| `prices_address_logos` | `Text`, default `""` | Dedicated field above Order notes |
| `gs_code` | `String(100)`, default `""` | Alphanumeric GS Code (hidden in form/active tabs, exposed in `Done`) |
| `status` | `String(20)`, default `"pending"` | `'pending' \| 'working' \| 'hold' \| 'done'` (synced with `finished: bool`) |
| `assigned_to` | `Text` (`StringListJSON`), default `"[]"` | JSON array of staff names (API `list[str]`) |
| `working_notes` | `Text`, default `""` | Optional notes captured on `Working` |
| `hold_reason` | `Text`, default `""` | Reason captured on `Hold` |
| `delivery_date` | `Date`, nullable | Date captured on `Done` (defaults to `today_local()`) |
| `delivered_by` | `Text` (`StringListJSON`), default `"[]"` | JSON array of delivery staff names (API `list[str]`) |
| `delivery_notes` | `Text`, default `""` | Optional notes captured on `Done` |

#### New Tables
- **`contacts`**: `id`, `name` (`String(200)`, Title Case, indexed), `phone` (`String(50)`), `email` (`String(200)`), `address` (`Text`), `notes` (`Text`), `created_by`, `updated_by`, `created_at`, `updated_at`.
- **`useful_infos`**: `id`, `title` (`String(200)`, indexed), `content_html` (`Text` — sanitized rich notes & tables), `plain_text` (`Text` — extracted searchable text), `created_by`, `updated_by`, `created_at`, `updated_at`.

### 2.2 Schemas, Endpoints & Export (`backend/app/schemas.py`, `backend/app/main.py`, `backend/app/exporter.py`)

- **Orders, Filters & Stats**:
  - Extend `StatusFilter` to `Literal["all", "pending", "working", "hold", "due_today", "overdue", "finished", "done"]`.
  - `"pending"` filters `Order.status == "pending"`; `"working"` filters `Order.status == "working"`; `"hold"` filters `Order.status == "hold"`; `"done"` / `"finished"` filter `Order.status == "done"` (`finished.is_(True)`). `"due_today"` and `"overdue"` filter non-done (`finished.is_(False)`).
  - Sync `status` and `finished`: setting `status="done"` sets `finished=True` (+ `finished_at` & default `delivery_date=today_local()`); setting `status` to `pending`/`working`/`hold` sets `finished=False` and `finished_at=None`. Legacy `PATCH {"finished": true/false}` maps cleanly to `"done"` / `"pending"`.
  - `Stats` adds `pending_orders`, `working_orders`, `hold_orders` alongside `open_orders`, `due_today`, `overdue`.
  - Extend `q` search to `Order.brand` and `Order.prices_address_logos` (and `Order.gs_code` on `done`/`finished`), plus add `brand` / `brand_exact` filter params and `GET /api/brands`.
- **Bulk Operations**:
  - `POST /api/orders/bulk-status`: accepts `ids` (1–50), `status`, `assigned_to` (`list[str]`), `working_notes`, `hold_reason`, `delivery_date`, `delivered_by` (`list[str]`), `delivery_notes`. Enforces `len(assigned_to) >= 1` for `working`; never sets `gs_code` in bulk.
  - `POST /api/orders/bulk-delete`: accepts `ids` (1–50) and atomically archives every order to `deleted_orders` (Trash-safe).
- **Contacts Directory & Useful Info APIs**:
  - `GET /api/contacts` (`?q=`), `POST /api/contacts`, `PATCH /api/contacts/{id}`, `DELETE /api/contacts/{id}`.
  - `GET /api/useful-info` (`?q=&page=&page_size=`), `POST /api/useful-info`, `PATCH /api/useful-info/{id}`, `DELETE /api/useful-info/{id}` (HTML sanitized + `plain_text` extracted server-side).
- **Excel Export (`backend/app/exporter.py`)**:
  - Rename `"Code"` header to `"Product code"`.
  - Preserve existing columns and add `Brand`, `Prices / Address / Logos`, `Status`, `Assigned to` (comma-joined), `Working notes`, `Hold reason`, `Delivery date`, `Delivered by` (comma-joined), `Delivery notes`, and `GS Code`.

---

## 3. Frontend UI & Workflow Changes (Phases 2–4)

### 3.1 Order Form (`frontend/src/components/OrderForm.jsx`)
- Row 1: `Date` | `ETA`
- Row 2: `Customer name` (half) | `Product code` (half)
- Row 3: `Brand` (half, with autocomplete combobox) | `Product name` (half)
- Bold entry styling on `Customer name`, `Brand`, `Product name`, `Quantity`, and key fields.
- Remove **all** placeholder text across form fields.
- Compact `Sizes` strip (`Print: [W] × [H] [cm|in]` + `Board: [W] × [H] [cm|in]`), lowercase `cm`/`in`, `product_unit` round-tripped in edit mode.
- Numeric `Quantity` input box (no dropdown; loads any legacy quantity in edit mode).
- Compact `UV` & `Type` toggles side-by-side with unified active primary color (`No UV` and `New` colored by default).
- Add `Prices / Address / Logos` textarea directly above `Order notes`.
- Keep `gs_code` hidden in the form.

### 3.2 Main Dashboard, Table & Modals (`App.jsx`, `OrdersTable.jsx`, `OrderDetailDialog.jsx`, `AttachmentViewer.jsx`)
- **Table & Card Visual Hierarchy**:
  - Show S.No without `#` (e.g. `1`, not `#1`).
  - Date chip bumped to ~`text-sm` (`14px`) `font-semibold` with slightly more padding (smaller than `16px` bold Customer name).
  - Bigger/bolder `Customer name` (`16px` bold) and `Brand · Product name` (`14px` semibold).
  - Show `Prices / Address / Logos` in full under Specification and `Order notes` in full under Notes (no `line-clamp-1`, no `"Show more"` cutoff).
  - Compact `Ref. files` column showing 1 thumbnail/file + `+N` button opening all files inside `AttachmentViewer` (with Next/Prev + thumbnail strip).
- **Status Tabs, `...` Menu & Transition Dialogs**:
  - Primary tabs: `Pending` | `Working` | `Hold` | `Done` | `All` + `...` button revealing `Due today` and `Overdue`.
  - Per-row status `<select>` (`Pending`, `Working`, `Hold`, `Done`):
    - `Working`: multi-select profile chips + `+ Add person` (`POST /api/profiles`) + optional `Working notes`; pre-fills existing values; `Working` tab + mobile cards show `Assigned to` (chips) and `Working notes`.
    - `Hold`: `Hold reason` dialog; `Hold` tab shows `Hold status` column.
    - `Done`: `Delivery date` (default today, editable) + `Delivered by` (same multi-select profile chips + `+ Add person`) + optional `GS Code` (alphanumeric) + optional `Delivery notes`; `Done` tab + mobile cards show `Delivery date`, `Delivered by` (chips), `GS Code`, and `Delivery notes`.
- **Multi-Select Bulk Actions + Double Confirmation**:
  - Row + header checkboxes; bulk `Set Status` (opens Working/Hold/Done dialog if applicable, without GS Code) and `Move to Trash` — both enforce 2-step double confirmation.
- **Edit Dialog & Adobe-Style Close Prompt**:
  - `OrderDetailDialog` renders `OrderForm` in edit mode (single source of truth), preserves attachment management, keeps `Save changes` button, and triggers `"Save changes before closing? (Yes / No / Cancel)"` when closing with unsaved edits.
- **Loading States & Sort Fix**:
  - Branded shimmer skeletons across `LoginPage`, `OrdersTable`, `TrashDialog`, `ContactsDirectory`, and `UsefulInfo`.
  - Live `fetching` progress bar + translucent loading feedback on filter, sort, search, edit, status change, and delete.
  - Responsive `↑ Asc` / `↓ Desc` sort toggle with visible icon + label updates.

### 3.3 New Sections (Phase 4)
- Header 3-tab switcher (`Worklist` | `Directory` with Contacts icon | `Useful Info` with Book icon):
  - **`ContactsDirectory.jsx`**: Searchable inline-editable table (`Name`, `Phone`, `Email`, `Address`, `Notes`) + `+ Add Contact` + mobile cards.
  - **`UsefulInfo.jsx`**: Searchable, paginated notes & embedded table editor (Bold, Italic, Lists, Insert Table, `+ Row`, `+ Col`, Delete Row/Col).

---

## 4. Phased Implementation & Verification

1. **Phase 1 — Backend & Database (Current)**: Models, migrations, schemas, order/bulk/contacts/useful-info endpoints, Excel exporter, and comprehensive `pytest` suite (`test_pure.py` + `test_api.py`).
2. **Phase 2 — Form, Table Visuals & Attachment Gallery**: `OrderForm.jsx`, `OrdersTable.jsx`, `AttachmentViewer.jsx`, `format.js`.
3. **Phase 3 — Status Workflows, Bulk Actions, Edit Prompt, Loading & Sort Fix**: `App.jsx`, `OrderDetailDialog.jsx`, `StatusDialogs`, `LoginPage.jsx`, `TrashDialog.jsx`.
4. **Phase 4 — Contacts Directory & Useful Info**: `ContactsDirectory.jsx`, `UsefulInfo.jsx`, header navigation.
5. **Phase 5 — Full Regression, Build & Docker Check**: `pytest`, `npm run build`, headless Chrome smoke checks on desktop & mobile, and `AI_CONTEXT.md` update.
