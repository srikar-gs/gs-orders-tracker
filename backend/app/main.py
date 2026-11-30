from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from .config import settings, today_local
from .db import Base, SessionLocal, engine, get_db
from .exporter import build_workbook
from .models import Order, Profile
from .schemas import LoginIn, LoginOut, OrderCreate, OrderOut, OrdersPage, OrderUpdate, ProfileIn, ProfileOut, Stats, to_title_case
from .security import make_token, read_token

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
StatusFilter = Literal["all", "pending", "due_today", "overdue", "finished"]

bearer = HTTPBearer(auto_error=False)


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
    return {"ok": True}  # point the uptime pinger here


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


def build_query(status_filter: str, q: str | None):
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
                Order.product_size.ilike(like),
                Order.details.ilike(like),
            )
        )

    if status_filter == "finished":
        return stmt.order_by(Order.finished_at.desc(), Order.id.desc())
    # Pending first, then soonest ETA first (orders without an ETA go last), newest on ties.
    no_eta_last = case((Order.eta.is_(None), 1), else_=0)
    return stmt.order_by(Order.finished.asc(), no_eta_last.asc(), Order.eta.asc(), Order.id.desc())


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
):
    """Paginated order list for the dashboard; /orders remains available for integrations."""
    statement = build_query(status_filter, q)
    total = db.scalar(select(func.count()).select_from(statement.order_by(None).subquery())) or 0
    items = db.scalars(statement.offset((page - 1) * page_size).limit(page_size)).all()
    return OrdersPage(items=items, total=total, page=page, page_size=page_size)


@api.get("/orders/export")
def export_orders(
    _: User,
    db: Db,
    status_filter: Annotated[StatusFilter, Query(alias="status")] = "all",
    q: str | None = None,
):
    rows = db.scalars(build_query(status_filter, q)).all()
    filename = f"orders-{today_local().isoformat()}.xlsx"
    return Response(
        content=build_workbook(rows),
        media_type=XLSX,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@api.post("/orders", response_model=OrderOut, status_code=201)
def create_order(body: OrderCreate, user: User, db: Db):
    order = Order(**body.model_dump(), created_by=user)
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


@api.patch("/orders/{order_id}", response_model=OrderOut)
def update_order(order_id: int, body: OrderUpdate, _: User, db: Db):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Order not found")
    changes = body.model_dump(exclude_unset=True)
    for key, value in changes.items():
        if value is None and key != "eta":  # only the ETA can be cleared
            continue
        setattr(order, key, value)
    if "finished" in changes and changes["finished"] is not None:
        order.finished_at = datetime.now(timezone.utc) if changes["finished"] else None
    db.commit()
    db.refresh(order)
    return order


@api.delete("/orders/{order_id}", status_code=204)
def delete_order(order_id: int, _: User, db: Db):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Order not found")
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
    if settings.users:
        with SessionLocal() as db:
            if not db.scalar(select(func.count()).select_from(Profile)):
                for name in settings.users:
                    db.add(Profile(name=to_title_case(name)))
                db.commit()
    yield


app = FastAPI(title="Order tracker", lifespan=lifespan)
app.include_router(api)

if Path(settings.frontend_dist).is_dir():
    # Production: FastAPI also serves the built React app.
    app.mount("/", StaticFiles(directory=settings.frontend_dist, html=True), name="web")
else:

    @app.get("/")
    def root():
        return {"message": "API is running. Use the Vite dev server (npm run dev) or build the frontend."}
