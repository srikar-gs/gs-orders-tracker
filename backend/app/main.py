from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
import logging
from pathlib import Path
from threading import BoundedSemaphore
from uuid import uuid4
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, Query, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import case, func, or_, select, text
from sqlalchemy.orm import Session, raiseload

from .config import settings, today_local
from .db import Base, SessionLocal, apply_lightweight_migrations, engine, get_db
from .exporter import build_workbook
from .images import make_webp_thumbnail
from .models import DeletedOrder, Order, OrderAttachment, PendingObjectDeletion, Profile
from .schemas import BulkOrderCreate, CleanupSelection, DeletedOrderOut, LoginIn, LoginOut, OrderCreate, OrderOut, OrdersPage, OrderUpdate, ProfileIn, ProfileOut, Stats, TrashSelection, to_title_case
from .security import make_token, read_token
from .schemas import validate_board_size
from .storage import configured as storage_configured, delete as delete_from_storage, upload as upload_to_storage, verify_bucket
from .storage import bucket_usage, delete_batch

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
StatusFilter = Literal["all", "pending", "due_today", "overdue", "finished"]
SortField = Literal["default", "customer_name", "product_name", "product_size", "quantity", "priority", "order_type", "order_date", "eta"]
SortDirection = Literal["asc", "desc"]

bearer = HTTPBearer(auto_error=False)
logger = logging.getLogger("order_tracker")
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
FILE_TYPES = IMAGE_TYPES | {
    "application/pdf",
    "text/plain",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
FILE_SUFFIXES = {
    "application/pdf": ".pdf",
    "text/plain": ".txt",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
}
MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024
MAX_EXPORT_ORDERS = 5_000
CLEANUP_BATCH = 50
BOARD_FIELDS = ("board_width", "board_height", "board_unit")
export_slot = BoundedSemaphore(1)


def current_user(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    db: Session = Depends(get_db),
) -> str:
    username = read_token(settings.secret_key, creds.credentials, settings.token_max_age) if creds else None
    if not username:
        raise HTTPException(401, "Please select your profile again", headers={"WWW-Authenticate": "Bearer"})
    profile = db.scalar(select(Profile).where(func.lower(Profile.name) == username.lower()))
    if not profile:
        raise HTTPException(401, "Profile not found — please select your profile again", headers={"WWW-Authenticate": "Bearer"})
    return profile.name


User = Annotated[str, Depends(current_user)]
Db = Annotated[Session, Depends(get_db)]

api = APIRouter(prefix="/api")


@api.get("/health")
def health():
    return {"ok": True}  # liveness: suitable for an uptime pinger


@api.get("/ready")
def ready(db: Db):
    """An upload outage should not restart a service that can still serve orders."""
    try:
        db.execute(select(1))
    except Exception:
        logger.exception("Database readiness check failed")
        raise HTTPException(503, "The order database is unavailable.")
    return {"ok": True}


@api.get("/preflight")
def preflight(db: Db):
    """Readiness check used by the UI before it starts loading orders."""
    checks = {"database": False, "object_storage": False}
    try:
        db.execute(select(1))
        checks["database"] = True
    except Exception:
        logger.exception("Preflight database check failed")
    try:
        if storage_configured():
            verify_bucket()
            checks["object_storage"] = True
        else:
            logger.error("Cloudflare R2 is not configured")
    except Exception:
        logger.exception("Preflight object storage check failed")
    if not all(checks.values()):
        raise HTTPException(503, detail={"message": "A required service is unavailable.", "checks": checks})
    return {"ok": True, "checks": checks}


@api.get("/profiles", response_model=list[ProfileOut])
def list_profiles(db: Db):
    return db.scalars(select(Profile).order_by(Profile.name.asc())).all()


@api.post("/profiles", response_model=LoginOut, status_code=201)
def create_profile(body: ProfileIn, db: Db):
    existing = db.scalar(select(Profile).where(func.lower(Profile.name) == body.name.lower()))
    if existing:
        raise HTTPException(409, f'Profile "{existing.name}" already exists. Click it to sign in.')
    profile = Profile(name=body.name)
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return LoginOut(token=make_token(settings.secret_key, profile.name), username=profile.name)


@api.post("/login", response_model=LoginOut)
def login(body: LoginIn, db: Db):
    profile = db.scalar(select(Profile).where(func.lower(Profile.name) == body.username.lower()))
    if not profile:
        raise HTTPException(404, "Profile not found")
    return LoginOut(token=make_token(settings.secret_key, profile.name), username=profile.name)


@api.patch("/profiles/{profile_id}", response_model=ProfileOut)
def update_profile(profile_id: int, body: ProfileIn, db: Db):
    profile = db.get(Profile, profile_id)
    if not profile:
        raise HTTPException(404, "Profile not found")
    dup = db.scalar(
        select(Profile).where(func.lower(Profile.name) == body.name.lower(), Profile.id != profile_id)
    )
    if dup:
        raise HTTPException(409, f'Profile "{dup.name}" already exists.')
    profile.name = body.name
    db.commit()
    db.refresh(profile)
    return profile


@api.delete("/profiles/{profile_id}", status_code=204)
def delete_profile(profile_id: int, db: Db):
    profile = db.get(Profile, profile_id)
    if not profile:
        raise HTTPException(404, "Profile not found")
    db.delete(profile)
    db.commit()
    return Response(status_code=204)


@api.get("/me")
def me(user: User):
    return {"username": user}


def build_query(
    status_filter: str,
    q: str | None,
    *,
    customer: str | None = None,
    customer_exact: bool = False,
    product: str | None = None,
    product_exact: bool = False,
    product_size: str | None = None,
    order_type: Literal["new", "adjustment"] | None = None,
    priority: Literal["low", "medium", "high"] | None = None,
    color: Literal["1 Col", "2 Col", "4 Col"] | None = None,
    quantity_min: int | None = None,
    quantity_max: int | None = None,
    order_date_from: date | None = None,
    order_date_to: date | None = None,
    eta_from: date | None = None,
    eta_to: date | None = None,
    sort_by: SortField = "default",
    sort_direction: SortDirection = "asc",
):
    today = today_local()
    stmt = select(Order)
    if status_filter == "pending":
        stmt = stmt.where(Order.finished.is_(False))
    elif status_filter == "due_today":
        stmt = stmt.where(Order.finished.is_(False), Order.eta == today)
    elif status_filter == "overdue":
        stmt = stmt.where(Order.finished.is_(False), Order.eta < today)
    elif status_filter == "finished":
        stmt = stmt.where(Order.finished.is_(True))

    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Order.customer_name.ilike(like),
                Order.product_name.ilike(like),
                Order.order_code.ilike(like),
                Order.product_size.ilike(like),
                Order.order_type.ilike(like),
                Order.details.ilike(like),
            )
        )

    def add_text_filter(column, value: str | None):
        nonlocal stmt
        if value and value.strip():
            stmt = stmt.where(column.ilike(f"%{value.strip()}%"))

    if customer_exact and customer and customer.strip():
        stmt = stmt.where(func.lower(Order.customer_name) == customer.strip().lower())
    else:
        add_text_filter(Order.customer_name, customer)
    if product_exact and product and product.strip():
        stmt = stmt.where(func.lower(Order.product_name) == product.strip().lower())
    else:
        add_text_filter(Order.product_name, product)
    add_text_filter(Order.product_size, product_size)
    if order_type:
        stmt = stmt.where(Order.order_type == order_type)
    if priority:
        stmt = stmt.where(Order.priority == priority)
    if color:
        stmt = stmt.where(Order.color == color)
    if quantity_min is not None:
        stmt = stmt.where(Order.quantity >= quantity_min)
    if quantity_max is not None:
        stmt = stmt.where(Order.quantity <= quantity_max)
    if order_date_from:
        stmt = stmt.where(Order.order_date >= order_date_from)
    if order_date_to:
        stmt = stmt.where(Order.order_date <= order_date_to)
    if eta_from:
        stmt = stmt.where(Order.eta >= eta_from)
    if eta_to:
        stmt = stmt.where(Order.eta <= eta_to)

    if sort_by != "default":
        columns = {
            "customer_name": Order.customer_name,
            "product_name": Order.product_name,
            "product_size": Order.product_size,
            "quantity": Order.quantity,
            "priority": Order.priority,
            "order_type": Order.order_type,
            "order_date": Order.order_date,
            "eta": Order.eta,
        }
        column = columns[sort_by]
        direction = column.desc() if sort_direction == "desc" else column.asc()
        if sort_by == "eta":
            return stmt.order_by(case((Order.eta.is_(None), 1), else_=0).asc(), direction, Order.id.desc())
        return stmt.order_by(direction, Order.id.desc())

    if status_filter == "finished":
        return stmt.order_by(Order.finished_at.desc(), Order.id.desc())
    # The default is newest-first so each month forms one Explorer-style group in the table.
    return stmt.order_by(Order.finished.asc(), Order.order_date.desc(), Order.id.desc())


@api.get("/orders", response_model=list[OrderOut])
def list_orders(
    _: User,
    db: Db,
    status_filter: Annotated[StatusFilter, Query(alias="status")] = "pending",
    q: str | None = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 300,
):
    return db.scalars(build_query(status_filter, q).limit(limit)).all()


@api.get("/orders/page", response_model=OrdersPage)
def list_orders_page(
    _: User,
    db: Db,
    status_filter: Annotated[StatusFilter, Query(alias="status")] = "pending",
    q: str | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
    customer: str | None = None,
    customer_exact: bool = False,
    product: str | None = None,
    product_exact: bool = False,
    product_size: str | None = None,
    order_type: Literal["new", "adjustment"] | None = None,
    priority: Literal["low", "medium", "high"] | None = None,
    color: Literal["1 Col", "2 Col", "4 Col"] | None = None,
    quantity_min: Annotated[int | None, Query(ge=1)] = None,
    quantity_max: Annotated[int | None, Query(ge=1)] = None,
    order_date_from: date | None = None,
    order_date_to: date | None = None,
    eta_from: date | None = None,
    eta_to: date | None = None,
    sort_by: SortField = "default",
    sort_direction: SortDirection = "asc",
):
    """Paginated order list for the dashboard; /orders remains available for integrations."""
    statement = build_query(
        status_filter,
        q,
        customer=customer,
        customer_exact=customer_exact,
        product=product,
        product_exact=product_exact,
        product_size=product_size,
        order_type=order_type,
        priority=priority,
        color=color,
        quantity_min=quantity_min,
        quantity_max=quantity_max,
        order_date_from=order_date_from,
        order_date_to=order_date_to,
        eta_from=eta_from,
        eta_to=eta_to,
        sort_by=sort_by,
        sort_direction=sort_direction,
    )
    total = db.scalar(select(func.count()).select_from(statement.order_by(None).subquery())) or 0
    items = db.scalars(statement.offset((page - 1) * page_size).limit(page_size)).all()
    return OrdersPage(items=items, total=total, page=page, page_size=page_size)


@api.get("/orders/export")
def export_orders(
    _: User,
    db: Db,
    status_filter: Annotated[StatusFilter, Query(alias="status")] = "all",
    q: str | None = None,
    customer: str | None = None,
    customer_exact: bool = False,
    product: str | None = None,
    product_exact: bool = False,
    product_size: str | None = None,
    order_type: Literal["new", "adjustment"] | None = None,
    priority: Literal["low", "medium", "high"] | None = None,
    color: Literal["1 Col", "2 Col", "4 Col"] | None = None,
    quantity_min: Annotated[int | None, Query(ge=1)] = None,
    quantity_max: Annotated[int | None, Query(ge=1)] = None,
    order_date_from: date | None = None,
    order_date_to: date | None = None,
    eta_from: date | None = None,
    eta_to: date | None = None,
):
    statement = build_query(
        status_filter, q, customer=customer, customer_exact=customer_exact, product=product,
        product_exact=product_exact, product_size=product_size, order_type=order_type, priority=priority,
        color=color, quantity_min=quantity_min, quantity_max=quantity_max,
        order_date_from=order_date_from, order_date_to=order_date_to,
        eta_from=eta_from, eta_to=eta_to,
    )
    if not export_slot.acquire(blocking=False):
        raise HTTPException(429, "An Excel export is already running. Try again in a moment.")
    try:
        rows = db.scalars(statement.options(raiseload(Order.attachments)).limit(MAX_EXPORT_ORDERS + 1)).all()
        if len(rows) > MAX_EXPORT_ORDERS:
            raise HTTPException(413, f"Excel exports are limited to {MAX_EXPORT_ORDERS:,} orders. Choose a smaller date range.")
        workbook = build_workbook(rows)
    finally:
        export_slot.release()
    filename = f"orders-{today_local().isoformat()}.xlsx"
    return Response(
        content=workbook,
        media_type=XLSX,
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "X-Order-Count": str(len(rows))},
    )


@api.post("/orders", response_model=OrderOut, status_code=201)
def create_order(body: OrderCreate, user: User, db: Db):
    order = Order(**body.model_dump(), created_by=user)
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


@api.post("/orders/bulk", response_model=list[OrderOut], status_code=201)
def create_orders_bulk(body: BulkOrderCreate, user: User, db: Db):
    """Save a batch atomically: either every entry is saved or none are."""
    orders = [Order(**item.model_dump(), created_by=user) for item in body.orders]
    try:
        db.add_all(orders)
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Bulk order save failed", extra={"order_count": len(orders), "user": user})
        raise HTTPException(500, "Could not save the order batch. Nothing was saved.")
    for order in orders:
        db.refresh(order)
    return orders


@api.post("/orders/{order_id}/attachments", response_model=OrderOut)
def upload_attachment(order_id: int, _: User, db: Db, file: UploadFile = File(...)):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Order not found")
    if file.content_type not in FILE_TYPES:
        raise HTTPException(415, "Upload an image, PDF, text, Word, or Excel file.")
    contents = file.file.read(MAX_ATTACHMENT_BYTES + 1)
    if not contents or len(contents) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(413, "Files must be between 1 byte and 15 MB.")
    thumbnail_contents = None
    if file.content_type in IMAGE_TYPES:
        try:
            thumbnail_contents = make_webp_thumbnail(contents)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    suffix = Path(file.filename or "attachment").suffix.lower()
    expected_suffix = FILE_SUFFIXES.get(file.content_type)
    if expected_suffix:
        if suffix != expected_suffix:
            raise HTTPException(415, "The file extension does not match its type.")
    elif suffix not in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
        suffix = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}[file.content_type]
    object_id = uuid4().hex
    stored_name = f"{'images' if thumbnail_contents else 'files'}/{object_id}{suffix}"
    thumbnail_name = f"thumbnails/{object_id}.webp" if thumbnail_contents else ""
    try:
        upload_to_storage(stored_name, contents, file.content_type)
        if thumbnail_contents:
            upload_to_storage(thumbnail_name, thumbnail_contents, "image/webp")
        db.add(OrderAttachment(order_id=order.id, original_name=Path(file.filename or "image").name, stored_name=stored_name, thumbnail_name=thumbnail_name, content_type=file.content_type, size=len(contents)))
        db.commit()
        db.refresh(order)
    except Exception:
        db.rollback()
        for key in (stored_name, thumbnail_name):
            if not key:
                continue
            try:
                delete_from_storage(key)
            except Exception:
                logger.exception("Could not clean up failed object storage upload", extra={"object_key": key})
        logger.exception("Order image upload failed", extra={"order_id": order_id})
        raise HTTPException(503, "Could not store the reference image. Check Cloudflare R2 settings.")
    return order


@api.patch("/orders/{order_id}", response_model=OrderOut)
def update_order(order_id: int, body: OrderUpdate, _: User, db: Db):
    order = db.get(Order, order_id, with_for_update=True)
    if not order:
        raise HTTPException(404, "Order not found")
    changes = body.model_dump(exclude_unset=True)
    finished_changed = changes.get("finished") is not None and changes["finished"] != order.finished
    width = changes.get("width_cm", order.width_cm)
    height = changes.get("height_cm", order.height_cm)
    if (width is None) != (height is None):
        raise HTTPException(422, "Width and height must both be provided in centimetres.")
    if "width_cm" in changes or "height_cm" in changes:
        changes["product_size"] = f"{width:g} × {height:g} CM" if width is not None else ""
    if any(field in changes for field in BOARD_FIELDS):
        board_width, board_height, board_unit = (
            changes.get(field, getattr(order, field)) for field in BOARD_FIELDS
        )
        try:
            validate_board_size(board_width, board_height, board_unit)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        if board_width is None:
            changes["board_unit"] = None
    for key, value in changes.items():
        if value is None and key not in ("eta", "width_cm", "height_cm", *BOARD_FIELDS):
            continue
        setattr(order, key, value)
    if finished_changed:
        order.finished_at = datetime.now(timezone.utc) if changes["finished"] else None
    db.commit()
    db.refresh(order)
    return order


def archived_copy(order: Order, user: str) -> DeletedOrder:
    return DeletedOrder(
        original_order_id=order.id,
        order_date=order.order_date,
        customer_name=order.customer_name,
        product_name=order.product_name,
        order_code=order.order_code,
        product_size=order.product_size,
        width_cm=order.width_cm,
        height_cm=order.height_cm,
        board_width=order.board_width,
        board_height=order.board_height,
        board_unit=order.board_unit,
        price=order.price,
        uv=order.uv,
        order_type=order.order_type,
        adjustment_kind=order.adjustment_kind,
        priority=order.priority,
        color=order.color,
        quantity=order.quantity,
        eta=order.eta,
        details=order.details,
        finished=order.finished,
        finished_at=order.finished_at,
        created_by=order.created_by,
        created_at=order.created_at,
        updated_at=order.updated_at,
        deleted_by=user,
        attachment_metadata=[
            {
                "original_name": attachment.original_name,
                "stored_name": attachment.stored_name,
                "thumbnail_name": attachment.thumbnail_name,
                "content_type": attachment.content_type,
                "size": attachment.size,
                "created_at": attachment.created_at.isoformat(),
            }
            for attachment in order.attachments
        ],
    )


@api.get("/maintenance/completed")
def preview_cleanup(cutoff: date, _: User, db: Db):
    conditions = (Order.finished.is_(True), Order.order_date <= cutoff)
    total = db.scalar(select(func.count()).select_from(Order).where(*conditions))
    orders = db.scalars(
        select(Order).where(*conditions).options(raiseload(Order.attachments))
        .order_by(Order.order_date, Order.id).limit(CLEANUP_BATCH)
    ).all()
    return {
        "total": total,
        "orders": [
            {"id": order.id, "customer": order.customer_name, "product": order.product_name, "date": order.order_date}
            for order in orders
        ],
    }


@api.post("/maintenance/completed")
def archive_completed(body: CleanupSelection, user: User, db: Db):
    orders = db.scalars(select(Order).where(
        Order.id.in_(body.order_ids), Order.finished.is_(True), Order.order_date <= body.cutoff,
    ).order_by(Order.id).with_for_update()).all()
    if len(orders) != len(set(body.order_ids)):
        raise HTTPException(409, "The list changed. Preview the completed orders again before moving them.")
    for order in orders:
        db.add(archived_copy(order, user))
        db.delete(order)
    db.commit()
    return {"moved": len(orders)}


@api.get("/maintenance/usage")
def storage_usage(_: User, db: Db):
    postgres = db.get_bind().dialect.name == "postgresql"
    if postgres:
        database_bytes = db.scalar(text("SELECT pg_database_size(current_database())"))
    else:
        database_bytes = db.scalar(text("PRAGMA page_count")) * db.scalar(text("PRAGMA page_size"))
    return {
        "database_bytes": database_bytes,
        "postgres": postgres,
        "active_orders": db.scalar(select(func.count()).select_from(Order)),
        "completed_orders": db.scalar(select(func.count()).select_from(Order).where(Order.finished.is_(True))),
        "trash_orders": db.scalar(select(func.count()).select_from(DeletedOrder)),
        "pending_files": db.scalar(select(func.count()).select_from(PendingObjectDeletion)),
        "r2_configured": storage_configured(),
    }


@api.get("/maintenance/bucket")
def measure_bucket(_: User):
    if not storage_configured():
        raise HTTPException(503, "Cloudflare R2 is not configured.")
    try:
        return bucket_usage()
    except Exception:
        logger.exception("Could not measure Cloudflare R2 storage")
        raise HTTPException(503, "Could not read bucket usage. Check the R2 dashboard or try again.")


@api.delete("/orders/{order_id}", status_code=204)
def delete_order(order_id: int, user: User, db: Db):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Order not found")
    db.add(archived_copy(order, user))
    db.delete(order)
    db.commit()
    return Response(status_code=204)


@api.get("/customers", response_model=list[str])
def customers(_: User, db: Db):
    """Past customer names (Title Case, deduplicated, most recent first) for the dropdown."""
    rows = db.execute(
        select(Order.customer_name)
        .group_by(Order.customer_name)
        .order_by(func.max(Order.id).desc())
        .limit(300)
    ).all()
    seen: set[str] = set()
    result: list[str] = []
    for (raw_name,) in rows:
        normalized = to_title_case(raw_name)
        key = normalized.lower()
        if key and key not in seen:
            seen.add(key)
            result.append(normalized)
    return result


def order_values(db: Session, column, *, title_case: bool = False) -> list[str]:
    rows = db.execute(
        select(column).where(column != "").group_by(column).order_by(func.max(Order.id).desc()).limit(300)
    ).all()
    seen: set[str] = set()
    result: list[str] = []
    for (raw_value,) in rows:
        value = to_title_case(raw_value) if title_case else raw_value.strip()
        key = value.lower()
        if key and key not in seen:
            seen.add(key)
            result.append(value)
    return result


@api.get("/products", response_model=list[str])
def products(_: User, db: Db):
    return order_values(db, Order.product_name, title_case=True)


@api.get("/sizes", response_model=list[str])
def sizes(_: User, db: Db):
    return order_values(db, Order.product_size)


@api.get("/trash", response_model=list[DeletedOrderOut])
def list_trash(_: User, db: Db):
    return db.scalars(select(DeletedOrder).order_by(DeletedOrder.deleted_at.desc(), DeletedOrder.id.desc())).all()


@api.get("/trash/page")
def trash_page(_: User, db: Db, page: Annotated[int, Query(ge=1)] = 1):
    total = db.scalar(select(func.count()).select_from(DeletedOrder))
    orders = db.scalars(
        select(DeletedOrder).order_by(DeletedOrder.deleted_at.desc(), DeletedOrder.id.desc())
        .offset((page - 1) * CLEANUP_BATCH).limit(CLEANUP_BATCH)
    ).all()
    return {
        "total": total,
        "page_size": CLEANUP_BATCH,
        "items": [
            DeletedOrderOut.model_validate(order).model_dump()
            | {"attachment_count": len(order.attachment_metadata or [])}
            for order in orders
        ],
    }


@api.post("/trash/{trash_id}/restore", response_model=OrderOut)
def restore_from_trash(trash_id: int, _: User, db: Db):
    archived = db.get(DeletedOrder, trash_id, with_for_update=True)
    if not archived:
        raise HTTPException(404, "Deleted order not found")
    order = Order(
        order_date=archived.order_date,
        customer_name=archived.customer_name,
        product_name=archived.product_name,
        order_code=archived.order_code,
        product_size=archived.product_size,
        width_cm=archived.width_cm,
        height_cm=archived.height_cm,
        board_width=archived.board_width,
        board_height=archived.board_height,
        board_unit=archived.board_unit,
        price=archived.price,
        uv=archived.uv,
        order_type=archived.order_type,
        adjustment_kind=archived.adjustment_kind,
        priority=archived.priority,
        color=archived.color,
        quantity=archived.quantity,
        eta=archived.eta,
        details=archived.details,
        finished=archived.finished,
        finished_at=archived.finished_at,
        created_by=archived.created_by,
        created_at=archived.created_at,
        updated_at=archived.updated_at,
    )
    for attachment in archived.attachment_metadata or []:
        order.attachments.append(OrderAttachment(
            **{**attachment, "created_at": datetime.fromisoformat(attachment["created_at"])}
        ))
    db.add(order)
    db.delete(archived)
    db.commit()
    db.refresh(order)
    return order


def queue_trash_purge(db: Session, orders: list[DeletedOrder]) -> None:
    keys = {
        attachment[field]
        for order in orders
        for attachment in order.attachment_metadata or []
        for field in ("stored_name", "thumbnail_name")
        if attachment.get(field)
    }
    db.add_all(PendingObjectDeletion(key=key) for key in keys)
    for order in orders:
        db.delete(order)
    db.commit()


def process_file_cleanup(db: Session) -> dict:
    pending = db.scalars(
        select(PendingObjectDeletion).order_by(PendingObjectDeletion.created_at, PendingObjectDeletion.key)
        .limit(100).with_for_update(skip_locked=True)
    ).all()
    removed = 0
    if pending:
        try:
            failed = delete_batch([item.key for item in pending])
        except Exception:
            logger.exception("File cleanup delayed. Objects stay queued for retry.")
        else:
            for item in pending:
                if item.key not in failed:
                    db.delete(item)
                    removed += 1
    db.commit()
    return {"removed_files": removed, "pending_files": db.scalar(select(func.count()).select_from(PendingObjectDeletion))}


@api.post("/maintenance/retry-files")
def retry_file_cleanup(_: User, db: Db):
    return process_file_cleanup(db)


@api.post("/trash/purge")
def purge_trash(body: TrashSelection, _: User, db: Db):
    orders = db.scalars(select(DeletedOrder).where(DeletedOrder.id.in_(body.ids)).order_by(DeletedOrder.id).with_for_update()).all()
    if len(orders) != len(set(body.ids)):
        raise HTTPException(409, "Trash changed. Refresh the list and select the orders again.")
    queue_trash_purge(db, orders)
    return {"removed_orders": len(orders), **process_file_cleanup(db)}


@api.delete("/trash/{trash_id}", status_code=204)
def permanently_delete_trash(trash_id: int, _: User, db: Db):
    archived = db.get(DeletedOrder, trash_id, with_for_update=True)
    if not archived:
        raise HTTPException(404, "Deleted order not found")
    queue_trash_purge(db, [archived])
    process_file_cleanup(db)
    return Response(status_code=204)


@api.delete("/trash", status_code=204)
def clear_trash(_: User, db: Db):
    orders = db.scalars(select(DeletedOrder).order_by(DeletedOrder.id).limit(CLEANUP_BATCH + 1).with_for_update()).all()
    if len(orders) > CLEANUP_BATCH:
        raise HTTPException(409, f"Trash has more than {CLEANUP_BATCH} orders. Delete one page at a time.")
    queue_trash_purge(db, orders)
    process_file_cleanup(db)
    return Response(status_code=204)


@api.get("/stats", response_model=Stats)
def stats(_: User, db: Db):
    today = today_local()

    def count(*conditions) -> int:
        return db.scalar(select(func.count()).select_from(Order).where(*conditions)) or 0

    unfinished = Order.finished.is_(False)
    return Stats(
        open_orders=count(unfinished),
        due_today=count(unfinished, Order.eta == today),
        overdue=count(unfinished, Order.eta < today),
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)  # creates the tables on first run
    apply_lightweight_migrations()
    if settings.users:
        with SessionLocal() as db:
            if not db.scalar(select(func.count()).select_from(Profile)):
                for name in settings.users:
                    db.add(Profile(name=to_title_case(name)))
                db.commit()
    if not storage_configured():
        logger.warning("Cloudflare R2 is not configured. Order entry works, but reference uploads require R2 configuration.")
    elif not settings.dev:
        try:
            await run_in_threadpool(verify_bucket)
        except Exception:
            logger.warning("Cloudflare R2 failed the startup check. Orders are available, but uploads may fail.", exc_info=True)
    logger.info("Database startup checks complete. Use /api/preflight to verify database and file storage together.")
    yield


app = FastAPI(title="Order tracker", lifespan=lifespan)


@app.exception_handler(Exception)
async def unexpected_error(_, exc: Exception):
    logger.exception("Unhandled server error", exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": "An unexpected server error occurred. It has been logged."})

app.include_router(api)

if Path(settings.frontend_dist).is_dir():
    # Production: FastAPI also serves the built React app.
    app.mount("/", StaticFiles(directory=settings.frontend_dist, html=True), name="web")
else:

    @app.get("/")
    def root():
        return {"message": "API is running. Use the Vite dev server (npm run dev) or build the frontend."}
