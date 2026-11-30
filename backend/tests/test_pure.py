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
        order_date=date(2026, 11, 27), customer_name="Ravi Traders", product_name="Brochures", product_size="24 x 36 in",
        price=12500.5, uv=True, order_type="adjustment", quantity=50, eta=date(2026, 11, 30),
        details="Gloss finish", finished=False, created_by="Alice",
    )
    no_eta = SimpleNamespace(**{**order.__dict__, "eta": None, "uv": False, "order_type": "new", "finished": True})
    ws = load_workbook(BytesIO(build_workbook([order, no_eta]))).active

    assert [c.value for c in ws[1]][:4] == ["Date", "Customer", "Product", "Size"]
    row = [c.value for c in ws[2]]
    assert row[1] == "Ravi Traders" and row[2] == "Brochures" and row[4] == 12500.5 and row[5] == "Yes" and row[6] == "Adjustment"
    assert row[7] == 50 and row[10] == "No" and row[11] == "Alice"
    assert ws[2][0].value.date() == date(2026, 11, 27)
    row2 = [c.value for c in ws[3]]
    assert row2[8] is None and row2[5] == "No" and row2[6] == "New" and row2[10] == "Yes"


def test_excel_export_with_no_orders():
    ws = load_workbook(BytesIO(build_workbook([]))).active
    assert ws.max_row == 1
