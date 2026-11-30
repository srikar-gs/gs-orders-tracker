"""API tests (need fastapi, sqlalchemy and httpx installed: pip install -r requirements-dev.txt)."""
from datetime import timedelta
from io import BytesIO

from openpyxl import load_workbook

from app.config import today_local


def make(client, auth, **overrides):
    body = {"customer_name": "Ravi Traders", "product_size": "24 x 36 in", "price": 12500, "quantity": 50}
    body.update(overrides)
    res = client.post("/api/orders", json=body, headers=auth)
    assert res.status_code == 201, res.text
    return res.json()


def test_health_needs_no_login(client):
    assert client.get("/api/health").json() == {"ok": True}


def test_profiles_and_login(client):
    profiles = client.get("/api/profiles").json()
    assert [p["name"] for p in profiles] == ["Alice", "Bob"]

    bad = client.post("/api/login", json={"username": "unknown"})
    assert bad.status_code == 404
    good = client.post("/api/login", json={"username": "ALICE"})
    assert good.status_code == 200 and good.json()["username"] == "Alice"

    created = client.post("/api/profiles", json={"name": "  ravi kumar "})
    assert created.status_code == 201 and created.json()["username"] == "Ravi Kumar"
    dup = client.post("/api/profiles", json={"name": "ravi kumar"})
    assert dup.status_code == 409

    ravi_id = [p["id"] for p in client.get("/api/profiles").json() if p["name"] == "Ravi Kumar"][0]
    renamed = client.patch(f"/api/profiles/{ravi_id}", json={"name": "ravi k"})
    assert renamed.status_code == 200 and renamed.json()["name"] == "Ravi K"
    assert client.delete(f"/api/profiles/{ravi_id}").status_code == 204
    assert "Ravi K" not in [p["name"] for p in client.get("/api/profiles").json()]


def test_orders_require_login(client):
    assert client.get("/api/orders").status_code == 401
    assert client.get("/api/orders", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_create_defaults_and_fields(client, auth):
    order = make(client, auth, uv=True, order_type="adjustment", details="Gloss")
    assert order["created_by"] == "Alice"
    assert order["order_date"] == today_local().isoformat()
    assert order["finished"] is False and order["eta"] is None
    assert order["uv"] is True and order["order_type"] == "adjustment"


def test_create_validation(client, auth):
    assert client.post("/api/orders", json={"customer_name": "  "}, headers=auth).status_code == 422
    assert client.post("/api/orders", json={"customer_name": "A", "quantity": 0}, headers=auth).status_code == 422
    assert client.post("/api/orders", json={"customer_name": "A", "price": -1}, headers=auth).status_code == 422
    assert client.post("/api/orders", json={"customer_name": "A", "order_type": "x"}, headers=auth).status_code == 422


def test_customer_name_is_trimmed_and_title_cased(client, auth):
    assert make(client, auth, customer_name="  srihari  TRADERS  ")["customer_name"] == "Srihari Traders"


def test_toggle_finished_and_filters(client, auth):
    today = today_local()
    a = make(client, auth, customer_name="Overdue Co", eta=(today - timedelta(days=2)).isoformat())
    b = make(client, auth, customer_name="Today Co", eta=today.isoformat())
    c = make(client, auth, customer_name="Later Co", eta=(today + timedelta(days=5)).isoformat())
    d = make(client, auth, customer_name="No ETA Co")

    def names(status, **params):
        res = client.get("/api/orders", params={"status": status, **params}, headers=auth)
        assert res.status_code == 200
        return [o["customer_name"] for o in res.json()]

    # Pending: soonest ETA first, orders without an ETA last
    assert names("pending") == ["Overdue Co", "Today Co", "Later Co", "No Eta Co"]
    assert names("overdue") == ["Overdue Co"]
    assert names("due_today") == ["Today Co"]

    done = client.patch(f"/api/orders/{a['id']}", json={"finished": True}, headers=auth).json()
    assert done["finished"] is True and done["finished_at"] is not None
    assert names("finished") == ["Overdue Co"]
    assert "Overdue Co" not in names("pending") and "Overdue Co" not in names("overdue")
    assert len(names("all")) == 4

    reopened = client.patch(f"/api/orders/{a['id']}", json={"finished": False}, headers=auth).json()
    assert reopened["finished"] is False and reopened["finished_at"] is None
    assert b["id"] and c["id"] and d["id"]


def test_search(client, auth):
    make(client, auth, customer_name="Lakshmi Stores", details="Matte lamination")
    make(client, auth, customer_name="Sai Enterprises", details="deliver to Benz Circle")
    names = lambda q: [o["customer_name"] for o in client.get("/api/orders", params={"status": "all", "q": q}, headers=auth).json()]
    assert names("lakshmi") == ["Lakshmi Stores"]
    assert names("benz") == ["Sai Enterprises"]
    assert names("lamination") == ["Lakshmi Stores"]
    assert names("zzz") == []


def test_patch_edit_and_clear_eta(client, auth):
    order = make(client, auth, eta=today_local().isoformat())
    res = client.patch(f"/api/orders/{order['id']}", json={"price": 999, "eta": None, "customer_name": None}, headers=auth)
    body = res.json()
    assert res.status_code == 200
    assert body["price"] == 999 and body["eta"] is None
    assert body["customer_name"] == "Ravi Traders"  # null never wipes required fields


def test_patch_and_delete_unknown_order(client, auth):
    assert client.patch("/api/orders/9999", json={"price": 1}, headers=auth).status_code == 404
    assert client.delete("/api/orders/9999", headers=auth).status_code == 404


def test_delete(client, auth):
    order = make(client, auth)
    assert client.delete(f"/api/orders/{order['id']}", headers=auth).status_code == 204
    assert client.get("/api/orders", params={"status": "all"}, headers=auth).json() == []


def test_customers_most_recent_first_without_duplicates(client, auth):
    make(client, auth, customer_name="Ravi")
    make(client, auth, customer_name="Sai")
    make(client, auth, customer_name="Ravi")
    assert client.get("/api/customers", headers=auth).json() == ["Ravi", "Sai"]


def test_stats(client, auth):
    today = today_local()
    make(client, auth, eta=(today - timedelta(days=1)).isoformat())
    make(client, auth, eta=today.isoformat())
    finished = make(client, auth, eta=today.isoformat())
    client.patch(f"/api/orders/{finished['id']}", json={"finished": True}, headers=auth)
    assert client.get("/api/stats", headers=auth).json() == {"open_orders": 2, "due_today": 1, "overdue": 1}


def test_export_xlsx(client, auth):
    make(client, auth, customer_name="Export Me", product_name="Flyers", uv=True)
    res = client.get("/api/orders/export", params={"status": "all"}, headers=auth)
    assert res.status_code == 200
    assert "spreadsheetml" in res.headers["content-type"]
    assert "attachment" in res.headers["content-disposition"]
    ws = load_workbook(BytesIO(res.content)).active
    assert ws[2][1].value == "Export Me" and ws[2][2].value == "Flyers" and ws[2][5].value == "Yes"
