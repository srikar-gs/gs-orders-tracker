"""Tests that need no web framework or database: config, login/tokens, Excel export."""
from datetime import date
from io import BytesIO
from types import SimpleNamespace

import pytest
from openpyxl import load_workbook

from app.config import load_settings, normalize_database_url, parse_users, today_local
from app.exporter import build_workbook
from app.security import check_password, make_token, read_token


def test_parse_users():
    assert parse_users("Alice:pw1, bob:p:w2 ,") == {"alice": "pw1", "bob": "p:w2"}


@pytest.mark.parametrize("bad", ["alice", "alice:", ":pw", "alice:pw,bob"])
def test_parse_users_rejects_bad_input(bad):
    with pytest.raises(ValueError):
        parse_users(bad)


def test_normalize_database_url():
    assert normalize_database_url("postgres://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert normalize_database_url("postgresql://u:p@h/db?sslmode=require") == (
        "postgresql+psycopg://u:p@h/db?sslmode=require"
    )
    assert normalize_database_url("sqlite:///./orders.db") == "sqlite:///./orders.db"


def test_production_refuses_to_start_without_secret():
    with pytest.raises(RuntimeError):
        load_settings({})
    ok = load_settings({"SECRET_KEY": "x" * 32})
    assert ok.users == {} and not ok.dev


def test_dev_mode_has_safe_defaults():
    s = load_settings({"APP_ENV": "dev"})
    assert s.dev and s.users == {}
    assert s.timezone == "Asia/Kolkata"


def test_check_password():
    users = {"alice": "pw-alice"}
    assert check_password(users, " Alice ", "pw-alice") == "alice"
    assert check_password(users, "alice", "wrong") is None
    assert check_password(users, "nobody", "pw-alice") is None
    assert check_password(users, "alice", "") is None


def test_token_round_trip_and_tampering():
    token = make_token("secret", "alice")
    assert read_token("secret", token, max_age=60) == "alice"
    assert read_token("other-secret", token, max_age=60) is None
    assert read_token("secret", token[:-2] + "xx", max_age=60) is None
    assert read_token("secret", "garbage", max_age=60) is None
    assert read_token("secret", token, max_age=-1) is None  # expired


def test_today_local_is_a_date():
    assert isinstance(today_local(), date)


def test_excel_export_round_trip():
    order = SimpleNamespace(
        order_date=date(2026, 11, 27), customer_name="Ravi Traders", product_name="Brochures", order_code="JOB-024", product_size="60 × 90",
        color="4 Col", priority="high", uv=True, order_type="adjustment", quantity=50, eta=date(2026, 11, 30),
        details="Gloss finish", finished=False, created_by="Alice",
    )
    no_eta = SimpleNamespace(**{**order.__dict__, "eta": None, "uv": False, "order_type": "new", "finished": True})
    ws = load_workbook(BytesIO(build_workbook([order, no_eta]))).active

    assert [c.value for c in ws[1]][:4] == ["S.No", "Date", "Customer", "Product"]
    row = [c.value for c in ws[2]]
    assert row[0] == 1 and row[2] == "Ravi Traders" and row[3] == "Brochures" and row[4] == "JOB-024" and row[6] == "4 Col" and row[7] == "High" and row[8] == "Yes" and row[9] == "Adjustment"
    assert row[10] == 50 and row[13] == "No" and row[14] == "Alice"
    assert ws[2][1].value.date() == date(2026, 11, 27)
    row2 = [c.value for c in ws[3]]
    assert row2[11] is None and row2[8] == "No" and row2[9] == "New" and row2[13] == "Yes"


def test_board_size_migration_leaves_existing_rows_blank(monkeypatch):
    from sqlalchemy import create_engine, text

    from app import db

    engine = create_engine("sqlite://")
    monkeypatch.setattr(db, "engine", engine)
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE orders (id INTEGER PRIMARY KEY)"))
        connection.execute(text("CREATE TABLE deleted_orders (id INTEGER PRIMARY KEY)"))
        connection.execute(text("INSERT INTO orders (id) VALUES (1)"))
        connection.execute(text("INSERT INTO deleted_orders (id) VALUES (1)"))

    db.apply_lightweight_migrations()
    db.apply_lightweight_migrations()
    with engine.connect() as connection:
        assert connection.execute(text("SELECT board_width, board_height, board_unit FROM orders")).one() == (None, None, None)
        assert connection.execute(text("SELECT board_width, board_height, board_unit FROM deleted_orders")).one() == (None, None, None)


def test_oversized_image_is_rejected_before_decoding(monkeypatch):
    from unittest.mock import MagicMock

    from app import images

    source = MagicMock()
    source.width, source.height = 5_001, 5_000
    opened = MagicMock()
    opened.__enter__.return_value = source
    monkeypatch.setattr(images.Image, "open", lambda _: opened)

    with pytest.raises(ValueError, match="25 megapixels"):
        images.make_webp_thumbnail(b"unused")
    source.thumbnail.assert_not_called()


def test_excel_export_with_no_orders():
    ws = load_workbook(BytesIO(build_workbook([]))).active
    assert ws.max_row == 1
