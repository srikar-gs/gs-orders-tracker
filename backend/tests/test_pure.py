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


def test_excel_export_includes_new_workflow_columns():
    order = SimpleNamespace(
        order_date=date(2026, 12, 8),
        customer_name="Srihari Traders",
        brand="Airtel Business",
        product_name="Visiting Cards",
        order_code="VC-104",
        product_size="9 × 5.4 cm",
        color="4 Col",
        priority="high",
        uv=True,
        order_type="new",
        quantity=500,
        eta=date(2026, 12, 10),
        prices_address_logos="₹2,400 · Benz Circle",
        details="350gsm matte",
        finished=True,
        created_by="Srikar",
        status="done",
        assigned_to=["Ramesh", "Srikar"],
        working_notes="Lamination done",
        hold_reason="",
        delivery_date=date(2026, 12, 9),
        delivered_by=["Srinivas", "Ramesh"],
        delivery_notes="Handed to branch manager",
        gs_code="GS26A04",
    )
    ws = load_workbook(BytesIO(build_workbook([order]))).active
    headers = [c.value for c in ws[1]]
    assert headers[4] == "Product code"
    assert headers[15:] == [
        "Brand", "Prices / Address / Logos", "Status", "Assigned to",
        "Working notes", "Hold reason", "Delivery date", "Delivered by",
        "Delivery notes", "GS Code",
    ]
    row = [c.value for c in ws[2]]
    assert row[15] == "Airtel Business"
    assert row[16] == "₹2,400 · Benz Circle"
    assert row[17] == "Done"
    assert row[18] == "Ramesh, Srikar"
    assert row[19] == "Lamination done"
    assert ws[2][21].value.date() == date(2026, 12, 9)
    assert row[22] == "Srinivas, Ramesh"
    assert row[23] == "Handed to branch manager"
    assert row[24] == "GS26A04"


def test_legacy_migration_backfills_status_product_unit_and_empty_lists(monkeypatch):
    from sqlalchemy import create_engine, text

    from app import db

    engine = create_engine("sqlite://")
    monkeypatch.setattr(db, "engine", engine)
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE orders (id INTEGER PRIMARY KEY, width_cm FLOAT, finished BOOLEAN)"))
        connection.execute(text("CREATE TABLE deleted_orders (id INTEGER PRIMARY KEY, width_cm FLOAT, finished BOOLEAN)"))
        connection.execute(text("INSERT INTO orders (id, width_cm, finished) VALUES (1, 60.0, 1), (2, NULL, 0)"))
        connection.execute(text("INSERT INTO deleted_orders (id, width_cm, finished) VALUES (1, 30.0, 0)"))

    db.apply_lightweight_migrations()
    db.apply_lightweight_migrations()
    with engine.connect() as connection:
        rows = connection.execute(text("SELECT id, status, product_unit, assigned_to, delivered_by FROM orders ORDER BY id")).all()
        assert rows == [
            (1, "done", "cm", "[]", "[]"),
            (2, "pending", None, "[]", "[]"),
        ]
        deleted = connection.execute(text("SELECT id, status, product_unit, assigned_to FROM deleted_orders")).one()
        assert deleted == (1, "pending", "cm", "[]")


def test_sanitize_useful_html_strips_scripts_and_preserves_tables():
    from app.main import sanitize_useful_html

    raw = '<p>Rates <b>2026</b></p><script>alert(1)</script><table><tr><th colspan="2">Sheet</th></tr><tr><td>Card</td><td>30x45 cm</td></tr></table>'
    clean_html, plain_text = sanitize_useful_html(raw)
    assert "<script>" not in clean_html and "alert" not in clean_html
    assert "<table>" in clean_html and '<th colspan="2">Sheet</th>' in clean_html
    assert "Rates 2026" in plain_text and "Card 30x45 cm" in plain_text
