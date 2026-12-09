"""API tests (need fastapi, sqlalchemy and httpx installed: pip install -r requirements-dev.txt)."""
from datetime import timedelta
from io import BytesIO

from openpyxl import load_workbook
from PIL import Image

from app.config import today_local


def make(client, auth, **overrides):
    body = {"customer_name": "Ravi Traders", "product_size": "60 × 90", "quantity": 50}
    body.update(overrides)
    res = client.post("/api/orders", json=body, headers=auth)
    assert res.status_code == 201, res.text
    return res.json()


def test_health_needs_no_login(client):
    assert client.get("/api/health").json() == {"ok": True}
    assert client.get("/api/ready").json() == {"ok": True}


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
    order = make(client, auth, uv=True, order_type="adjustment", details="Gloss", order_code="JOB-024", width_cm=60, height_cm=90)
    assert order["created_by"] == "Alice"
    assert order["order_date"] == today_local().isoformat()
    assert order["finished"] is False and order["eta"] is None
    assert order["uv"] is True and order["order_type"] == "adjustment"
    assert order["order_code"] == "JOB-024"
    assert order["width_cm"] == 60 and order["height_cm"] == 90


def test_create_validation(client, auth):
    assert client.post("/api/orders", json={"customer_name": "  "}, headers=auth).status_code == 422
    assert client.post("/api/orders", json={"customer_name": "A", "quantity": 0}, headers=auth).status_code == 422
    assert client.post("/api/orders", json={"customer_name": "A", "priority": "urgent"}, headers=auth).status_code == 422
    assert client.post("/api/orders", json={"customer_name": "A", "order_type": "x"}, headers=auth).status_code == 422
    assert client.post("/api/orders", json={"customer_name": "A", "width_cm": 12}, headers=auth).status_code == 422


def test_customer_name_is_trimmed_and_title_cased(client, auth):
    assert make(client, auth, customer_name="  srihari  TRADERS  ")["customer_name"] == "Srihari Traders"


def test_board_size_round_trips_without_conversion(client, auth):
    fields = ("board_width", "board_height", "board_unit")
    width, height = "24.12345678901234567890", "36.50"
    order = make(client, auth, width_cm=12, height_cm=18, board_width=width, board_height=height, board_unit="in")
    assert tuple(order[field] for field in fields) == (width, height, "in")
    assert order["width_cm"] == 12
    assert order["height_cm"] == 18

    path = f"/api/orders/{order['id']}"
    response = client.patch(path, json={"board_unit": "cm"}, headers=auth)
    assert response.status_code == 200
    assert tuple(response.json()[field] for field in fields) == (width, height, "cm")

    assert client.delete(path, headers=auth).status_code == 204
    archived = client.get("/api/trash", headers=auth).json()[0]
    assert tuple(archived[field] for field in fields) == (width, height, "cm")
    response = client.post(f"/api/trash/{archived['id']}/restore", headers=auth)
    assert response.status_code == 200
    restored = response.json()
    assert tuple(restored[field] for field in fields) == (width, height, "cm")

    response = client.patch(f"/api/orders/{restored['id']}", json={"board_width": None, "board_height": None}, headers=auth)
    assert response.status_code == 200
    assert tuple(response.json()[field] for field in fields) == (None, None, None)


def test_board_size_validates_pairs_positive_values_and_units(client, auth):
    for board in (
        {"board_width": "24", "board_unit": "in"},
        {"board_width": "0", "board_height": "36", "board_unit": "cm"},
        {"board_width": "24", "board_height": "36", "board_unit": "mm"},
        {"board_width": "24", "board_height": "36"},
    ):
        response = client.post("/api/orders", json={"customer_name": "Example", **board}, headers=auth)
        assert response.status_code == 422

    blank = make(client, auth, board_unit="in")
    assert blank["board_width"] is None and blank["board_height"] is None and blank["board_unit"] is None
    path = f"/api/orders/{blank['id']}"
    assert client.patch(path, json={"board_height": "36"}, headers=auth).status_code == 422
    response = client.patch(path, json={"board_width": "0.005", "board_height": "36", "board_unit": "in"}, headers=auth)
    assert response.status_code == 200
    assert response.json()["board_width"] == "0.005"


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

    # Pending: newest created entries first; monthly grouping is stable in the UI.
    assert names("pending") == ["No Eta Co", "Later Co", "Today Co", "Overdue Co"]
    assert names("overdue") == ["Overdue Co"]
    assert names("due_today") == ["Today Co"]

    done = client.patch(f"/api/orders/{a['id']}", json={"finished": True}, headers=auth).json()
    assert done["finished"] is True and done["finished_at"] is not None
    assert names("finished") == ["Overdue Co"]
    assert "Overdue Co" not in names("pending") and "Overdue Co" not in names("overdue")
    assert len(names("all")) == 4

    edited = client.patch(
        f"/api/orders/{a['id']}", json={"finished": True, "details": "Edited after completion"}, headers=auth
    ).json()
    assert edited["finished_at"] == done["finished_at"]

    reopened = client.patch(f"/api/orders/{a['id']}", json={"finished": False}, headers=auth).json()
    assert reopened["finished"] is False and reopened["finished_at"] is None
    assert b["id"] and c["id"] and d["id"]


def test_search(client, auth):
    make(client, auth, customer_name="Lakshmi Stores", details="Matte lamination", order_type="new")
    make(client, auth, customer_name="Sai Enterprises", details="deliver to Benz Circle", order_type="adjustment")
    names = lambda q: [o["customer_name"] for o in client.get("/api/orders", params={"status": "all", "q": q}, headers=auth).json()]
    assert names("lakshmi") == ["Lakshmi Stores"]
    assert names("benz") == ["Sai Enterprises"]
    assert names("lamination") == ["Lakshmi Stores"]
    assert names("new") == ["Lakshmi Stores"]
    assert names("zzz") == []


def test_order_page_filters_and_sorts(client, auth):
    make(client, auth, customer_name="Zebra Prints", product_name="Posters", product_size="A3", quantity=4, priority="high")
    make(
        client,
        auth,
        customer_name="Alpha Designs",
        product_name="Flyers",
        product_size="A4",
        quantity=8,
        priority="low",
        order_type="adjustment",
    )

    filtered = client.get(
        "/api/orders/page",
        params={"status": "all", "page": 1, "page_size": 10, "product": "fly", "order_type": "adjustment"},
        headers=auth,
    )
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["customer_name"] == "Alpha Designs"

    sorted_orders = client.get(
        "/api/orders/page",
        params={"status": "all", "page": 1, "page_size": 10, "sort_by": "customer_name", "sort_direction": "desc"},
        headers=auth,
    )
    assert [order["customer_name"] for order in sorted_orders.json()["items"]] == ["Zebra Prints", "Alpha Designs"]


def test_patch_edit_and_clear_eta(client, auth):
    order = make(client, auth, eta=today_local().isoformat())
    res = client.patch(f"/api/orders/{order['id']}", json={"priority": "high", "eta": None, "customer_name": None}, headers=auth)
    body = res.json()
    assert res.status_code == 200
    assert body["priority"] == "high" and body["eta"] is None
    assert body["customer_name"] == "Ravi Traders"  # null never wipes required fields


def test_dimensions_edit_and_trash_restore(client, auth):
    order = make(client, auth, width_cm=60, height_cm=90)
    assert order["product_size"] == "60 × 90 cm"
    assert order["product_unit"] == "cm"
    patched = client.patch(f"/api/orders/{order['id']}", json={"width_cm": 75}, headers=auth)
    assert patched.status_code == 200
    assert patched.json()["product_size"] == "75 × 90 cm"
    unit_changed = client.patch(f"/api/orders/{order['id']}", json={"product_unit": "in"}, headers=auth)
    assert unit_changed.status_code == 200
    assert unit_changed.json()["product_unit"] == "in"
    assert unit_changed.json()["product_size"] == "75 × 90 in"
    assert client.delete(f"/api/orders/{order['id']}", headers=auth).status_code == 204
    archived = client.get("/api/trash", headers=auth).json()[0]
    assert (archived["width_cm"], archived["height_cm"], archived["product_unit"]) == (75, 90, "in")
    restored = client.post(f"/api/trash/{archived['id']}/restore", headers=auth).json()
    assert (restored["width_cm"], restored["height_cm"], restored["product_unit"]) == (75, 90, "in")


def test_patch_and_delete_unknown_order(client, auth):
    assert client.patch("/api/orders/9999", json={"priority": "high"}, headers=auth).status_code == 404
    assert client.delete("/api/orders/9999", headers=auth).status_code == 404


def test_delete(client, auth):
    order = make(client, auth)
    assert client.delete(f"/api/orders/{order['id']}", headers=auth).status_code == 204
    assert client.get("/api/orders", params={"status": "all"}, headers=auth).json() == []


def test_trash_restores_and_permanently_deletes_orders(client, auth):
    order = make(client, auth, customer_name="Archive Me", product_name="Poster", product_size="A3")
    assert client.delete(f"/api/orders/{order['id']}", headers=auth).status_code == 204

    trash = client.get("/api/trash", headers=auth)
    assert trash.status_code == 200
    archived = trash.json()[0]
    assert archived["original_order_id"] == order["id"]
    assert archived["customer_name"] == "Archive Me"

    restored = client.post(f"/api/trash/{archived['id']}/restore", headers=auth)
    assert restored.status_code == 200
    assert restored.json()["customer_name"] == "Archive Me"
    assert client.get("/api/trash", headers=auth).json() == []

    assert client.delete(f"/api/orders/{restored.json()['id']}", headers=auth).status_code == 204
    archived_id = client.get("/api/trash", headers=auth).json()[0]["id"]
    assert client.delete(f"/api/trash/{archived_id}", headers=auth).status_code == 204
    assert client.get("/api/trash", headers=auth).json() == []


def test_customers_most_recent_first_without_duplicates(client, auth):
    make(client, auth, customer_name="Ravi")
    make(client, auth, customer_name="Sai")
    make(client, auth, customer_name="Ravi")
    assert client.get("/api/customers", headers=auth).json() == ["Ravi", "Sai"]


def test_product_and_size_suggestions(client, auth):
    make(client, auth, product_name="Visiting Cards", product_size="A4")
    make(client, auth, product_name="Posters", product_size="A3")
    assert client.get("/api/products", headers=auth).json() == ["Posters", "Visiting Cards"]
    assert client.get("/api/sizes", headers=auth).json() == ["A3", "A4"]


def test_stats(client, auth):
    today = today_local()
    make(client, auth, eta=(today - timedelta(days=1)).isoformat())
    working = make(client, auth, eta=today.isoformat())
    client.patch(f"/api/orders/{working['id']}", json={"status": "working", "assigned_to": ["Alice"]}, headers=auth)
    held = make(client, auth)
    client.patch(f"/api/orders/{held['id']}", json={"status": "hold", "hold_reason": "Logo needed"}, headers=auth)
    finished = make(client, auth, eta=today.isoformat())
    client.patch(f"/api/orders/{finished['id']}", json={"finished": True}, headers=auth)
    assert client.get("/api/stats", headers=auth).json() == {
        "open_orders": 3,
        "pending_orders": 1,
        "working_orders": 1,
        "hold_orders": 1,
        "due_today": 1,
        "overdue": 1,
    }


def test_export_xlsx(client, auth):
    make(client, auth, customer_name="Export Me", product_name="Flyers", uv=True)
    res = client.get("/api/orders/export", params={"status": "all"}, headers=auth)
    assert res.status_code == 200
    assert "spreadsheetml" in res.headers["content-type"]
    assert "attachment" in res.headers["content-disposition"]
    assert res.headers["x-order-count"] == "1"
    ws = load_workbook(BytesIO(res.content)).active
    assert ws[2][2].value == "Export Me" and ws[2][3].value == "Flyers" and ws[2][8].value == "Yes"


def test_export_filters_customer_date_and_priority(client, auth):
    day = today_local()
    make(client, auth, customer_name="Shirdi", priority="high", order_date=day.isoformat())
    make(client, auth, customer_name="Shirdi Press", priority="high", order_date=day.isoformat())
    make(client, auth, customer_name="Shirdi", priority="low", order_date=(day - timedelta(days=10)).isoformat())
    response = client.get("/api/orders/export", params={
        "status": "all", "customer": "Shirdi", "customer_exact": "true", "priority": "high",
        "order_date_from": day.isoformat(), "order_date_to": day.isoformat(),
    }, headers=auth)
    assert response.status_code == 200
    assert response.headers["x-order-count"] == "1"
    sheet = load_workbook(BytesIO(response.content)).active
    assert sheet.max_row == 2
    assert sheet[2][2].value == "Shirdi"


def test_selected_names_match_exactly_in_worklist_and_export(client, auth):
    exact = make(client, auth, customer_name="Shirdi", product_name="Table Book")
    make(client, auth, customer_name="Shirdi Press", product_name="Table Book")
    make(client, auth, customer_name="Shirdi", product_name="Table Book Cover")
    params = {"status": "all", "customer": "shirdi", "product": "table book"}

    page = client.get("/api/orders/page", params=params, headers=auth)
    assert page.json()["total"] == 3

    params.update(customer_exact=True, product_exact=True)
    page = client.get("/api/orders/page", params=params, headers=auth)
    assert [order["id"] for order in page.json()["items"]] == [exact["id"]]
    export = client.get("/api/orders/export", params=params, headers=auth)
    assert export.status_code == 200
    assert export.headers["x-order-count"] == "1"


def test_large_exports_return_a_range_hint(client, auth, monkeypatch):
    from app import main

    monkeypatch.setattr(main, "MAX_EXPORT_ORDERS", 1)
    make(client, auth)
    make(client, auth)
    response = client.get("/api/orders/export", headers=auth)
    assert response.status_code == 413
    assert "smaller date range" in response.json()["detail"]
    with main.export_slot:
        assert client.get("/api/orders/export", headers=auth).status_code == 429


def test_cleanup_reviews_only_old_completed_orders_and_retries_file_deletion(client, auth, monkeypatch):
    from app import main, storage

    monkeypatch.setattr(main, "upload_to_storage", lambda *_: None)
    monkeypatch.setattr(storage, "public_url", lambda key: f"https://uploads.example/{key}")
    day = today_local()
    cutoff = (day - timedelta(days=30)).isoformat()
    done = make(client, auth, order_date=cutoff, customer_name="Old Completed")
    stale = make(client, auth, order_date=cutoff, customer_name="Reopened")
    recent = make(client, auth, order_date=day.isoformat())
    pending = make(client, auth, order_date=cutoff)
    for order in (done, stale, recent):
        client.patch(f"/api/orders/{order['id']}", json={"finished": True}, headers=auth)

    attached = client.post(
        f"/api/orders/{done['id']}/attachments", headers=auth,
        files={"file": ("proof.txt", b"proof", "text/plain")},
    ).json()["attachments"][0]
    assert client.get("/api/maintenance/usage").status_code == 401
    preview = client.get("/api/maintenance/completed", params={"cutoff": cutoff}, headers=auth).json()
    assert preview["total"] == 2
    assert [row["id"] for row in preview["orders"]] == [done["id"], stale["id"]]

    client.patch(f"/api/orders/{stale['id']}", json={"finished": False}, headers=auth)
    response = client.post(
        "/api/maintenance/completed", json={"cutoff": cutoff, "order_ids": [done["id"], stale["id"]]}, headers=auth,
    )
    assert response.status_code == 409
    assert client.get("/api/trash/page", headers=auth).json()["total"] == 0
    assert client.post(
        "/api/maintenance/completed", json={"cutoff": cutoff, "order_ids": [done["id"]]}, headers=auth,
    ).json() == {"moved": 1}
    trash = client.get("/api/trash/page", headers=auth).json()["items"][0]
    assert trash["attachment_count"] == 1

    key = attached["url"].removeprefix("https://uploads.example/")
    monkeypatch.setattr(main, "delete_batch", lambda keys: set(keys))
    purge = client.post("/api/trash/purge", json={"ids": [trash["id"]]}, headers=auth)
    assert purge.json() == {"removed_orders": 1, "removed_files": 0, "pending_files": 1}
    usage = client.get("/api/maintenance/usage", headers=auth).json()
    assert usage["database_bytes"] > 0 and usage["pending_files"] == 1
    assert usage["active_orders"] == 3 and usage["trash_orders"] == 0
    deleted = []
    monkeypatch.setattr(main, "delete_batch", lambda keys: deleted.extend(keys) or set())
    assert client.post("/api/maintenance/retry-files", headers=auth).json() == {"removed_files": 1, "pending_files": 0}
    assert deleted == [key]
    remaining = client.get("/api/orders", params={"status": "all"}, headers=auth).json()
    assert {row["id"] for row in remaining} == {recent["id"], stale["id"], pending["id"]}


def test_bucket_measurement_has_bounded_pages(monkeypatch):
    from app import storage

    class FakeStorage:
        def get_paginator(self, _):
            return self

        def paginate(self, **_):
            for _ in range(10):
                yield {"Contents": [{"Size": 10}], "IsTruncated": True}
            raise AssertionError("The scan must stop after ten pages")

    monkeypatch.setattr(storage, "client", FakeStorage)
    assert storage.bucket_usage() == {"bytes": 100, "objects": 10, "complete": False}


def test_attachment_upload_creates_a_webp_thumbnail(client, auth, monkeypatch):
    from app import main, storage

    order = make(client, auth)
    uploaded = []
    monkeypatch.setattr(main, "upload_to_storage", lambda key, body, content_type: uploaded.append((key, body, content_type)))
    monkeypatch.setattr(storage, "public_url", lambda key: f"https://uploads.example/{key}")
    image = BytesIO()
    Image.new("RGB", (1200, 600), "navy").save(image, format="PNG")

    response = client.post(
        f"/api/orders/{order['id']}/attachments",
        headers=auth,
        files={"file": ("reference.png", image.getvalue(), "image/png")},
    )

    assert response.status_code == 200, response.text
    attachment = response.json()["attachments"][0]
    assert attachment["url"].startswith("https://uploads.example/images/")
    assert attachment["thumbnail_url"].startswith("https://uploads.example/thumbnails/")
    assert [item[2] for item in uploaded] == ["image/png", "image/webp"]
    with Image.open(BytesIO(uploaded[1][1])) as thumbnail:
        assert thumbnail.format == "WEBP"
        assert max(thumbnail.size) == 300

    assert client.delete(f"/api/orders/{order['id']}", headers=auth).status_code == 204
    archived = client.get("/api/trash", headers=auth).json()[0]
    restored = client.post(f"/api/trash/{archived['id']}/restore", headers=auth)
    assert restored.status_code == 200
    restored_files = restored.json()["attachments"]
    assert len(restored_files) == 1
    assert restored_files[0]["url"] == attachment["url"]
    assert restored_files[0]["thumbnail_url"] == attachment["thumbnail_url"]
    assert len(uploaded) == 2  # Restoring reuses the existing storage objects.


def test_reference_file_upload_needs_no_thumbnail(client, auth, monkeypatch):
    from app import main, storage

    order = make(client, auth)
    uploaded = []
    monkeypatch.setattr(main, "upload_to_storage", lambda key, body, content_type: uploaded.append((key, body, content_type)))
    monkeypatch.setattr(storage, "public_url", lambda key: f"https://uploads.example/{key}")

    response = client.post(
        f"/api/orders/{order['id']}/attachments",
        headers=auth,
        files={"file": ("instructions.pdf", b"%PDF-reference", "application/pdf")},
    )

    assert response.status_code == 200, response.text
    attachment = response.json()["attachments"][0]
    assert attachment["is_image"] is False
    assert attachment["url"].startswith("https://uploads.example/files/")
    assert len(uploaded) == 1 and uploaded[0][2] == "application/pdf"


def test_bulk_orders_and_preflight(client, auth, monkeypatch):
    from app import main

    monkeypatch.setattr(main, "storage_configured", lambda: True)
    monkeypatch.setattr(main, "verify_bucket", lambda: None)
    payload = {"orders": [{"customer_name": "One", "priority": "high"}, {"customer_name": "Two", "color": "4 Col"}]}
    result = client.post("/api/orders/bulk", json=payload, headers=auth)
    assert result.status_code == 201 and [item["customer_name"] for item in result.json()] == ["One", "Two"]
    assert client.get("/api/preflight").json()["ok"] is True


def test_brand_product_unit_prices_and_gs_code(client, auth):
    order = make(
        client,
        auth,
        brand="  Airtel   Business ",
        width_cm=10,
        height_cm=15,
        product_unit="in",
        prices_address_logos="₹2,400 · Benz Circle branch",
        gs_code="GS26A04",
    )
    assert order["brand"] == "Airtel Business"
    assert order["product_unit"] == "in"
    assert order["product_size"] == "10 × 15 in"
    assert order["prices_address_logos"] == "₹2,400 · Benz Circle branch"
    assert order["gs_code"] == "GS26A04"

    make(client, auth, brand="ITC")
    make(client, auth, brand="airtel business")
    assert client.get("/api/brands", headers=auth).json() == ["airtel business", "ITC"]

    # Brand filter + search
    page = client.get("/api/orders/page", params={"status": "all", "brand": "ITC"}, headers=auth).json()
    assert page["total"] == 1 and page["items"][0]["brand"] == "ITC"

    # GS Code hidden from pending search, searchable in done/finished
    assert client.get("/api/orders", params={"status": "pending", "q": "GS26A04"}, headers=auth).json() == []
    client.patch(f"/api/orders/{order['id']}", json={"status": "done"}, headers=auth)
    done_hits = client.get("/api/orders", params={"status": "done", "q": "GS26A04"}, headers=auth).json()
    assert [o["id"] for o in done_hits] == [order["id"]]

    # Invalid GS code punctuation rejected
    bad_gs = client.post("/api/orders", json={"customer_name": "Test", "gs_code": "GS@123!"}, headers=auth)
    assert bad_gs.status_code == 422


def test_working_hold_done_lists_and_snapshot_isolation(client, auth):
    # Cannot transition to working without at least one assignee
    order = make(client, auth, customer_name="Srihari Traders")
    assert client.patch(f"/api/orders/{order['id']}", json={"status": "working", "assigned_to": []}, headers=auth).status_code == 422

    # Create a temporary profile, assign snapshot to order, then rename & delete profile
    created_prof = client.post("/api/profiles", json={"name": "Ramesh Temp"})
    assert created_prof.status_code == 201
    temp_id = [p["id"] for p in client.get("/api/profiles").json() if p["name"] == "Ramesh Temp"][0]

    working = client.patch(
        f"/api/orders/{order['id']}",
        json={"status": "working", "assigned_to": ["Ramesh Temp", "Alice", "ramesh temp"], "working_notes": "Cutting & UV"},
        headers=auth,
    ).json()
    assert working["status"] == "working"
    assert working["assigned_to"] == ["Ramesh Temp", "Alice"]
    assert working["working_notes"] == "Cutting & UV"
    assert working["finished"] is False

    # Renaming or deleting the profile must NOT change existing order's plain-text snapshot
    client.patch(f"/api/profiles/{temp_id}", json={"name": "Ramesh New"})
    client.delete(f"/api/profiles/{temp_id}")
    fetched = client.get("/api/orders", params={"status": "working"}, headers=auth).json()
    assert len(fetched) == 1 and fetched[0]["assigned_to"] == ["Ramesh Temp", "Alice"]

    # Hold transition
    held = client.patch(
        f"/api/orders/{order['id']}",
        json={"status": "hold", "hold_reason": "Awaiting client logo"},
        headers=auth,
    ).json()
    assert held["status"] == "hold" and held["hold_reason"] == "Awaiting client logo"
    assert [o["id"] for o in client.get("/api/orders", params={"status": "hold"}, headers=auth).json()] == [order["id"]]

    # Done transition with delivered_by, delivery_date, delivery_notes, gs_code
    delivery_day = today_local().isoformat()
    done = client.patch(
        f"/api/orders/{order['id']}",
        json={
            "status": "done",
            "delivery_date": delivery_day,
            "delivered_by": ["Alice", "Bob"],
            "delivery_notes": "Sent via courier",
            "gs_code": "GS26B99",
        },
        headers=auth,
    ).json()
    assert done["status"] == "done" and done["finished"] is True
    assert done["delivery_date"] == delivery_day
    assert done["delivered_by"] == ["Alice", "Bob"]
    assert done["delivery_notes"] == "Sent via courier"
    assert done["gs_code"] == "GS26B99"

    # Trash archive & restore preserves all new fields & lists
    assert client.delete(f"/api/orders/{order['id']}", headers=auth).status_code == 204
    archived = client.get("/api/trash", headers=auth).json()[0]
    assert archived["assigned_to"] == ["Ramesh Temp", "Alice"]
    assert archived["delivered_by"] == ["Alice", "Bob"]
    assert archived["working_notes"] == "Cutting & UV"
    assert archived["hold_reason"] == "Awaiting client logo"
    assert archived["delivery_notes"] == "Sent via courier"
    assert archived["gs_code"] == "GS26B99"

    restored = client.post(f"/api/trash/{archived['id']}/restore", headers=auth).json()
    assert restored["assigned_to"] == ["Ramesh Temp", "Alice"]
    assert restored["delivered_by"] == ["Alice", "Bob"]
    assert restored["delivery_date"] == delivery_day
    assert restored["gs_code"] == "GS26B99"


def test_bulk_status_bulk_delete_and_legacy_empty_lists(client, auth):
    from sqlalchemy import text
    from app.db import SessionLocal

    o1 = make(client, auth, customer_name="Bulk One")
    o2 = make(client, auth, customer_name="Bulk Two")

    # Reject bulk working without assignees
    assert client.post(
        "/api/orders/bulk-status",
        json={"ids": [o1["id"], o2["id"]], "status": "working", "assigned_to": []},
        headers=auth,
    ).status_code == 422

    # Bulk working
    res = client.post(
        "/api/orders/bulk-status",
        json={
            "ids": [o1["id"], o2["id"]],
            "status": "working",
            "assigned_to": ["Alice", "Bob"],
            "working_notes": "Batch press run",
        },
        headers=auth,
    )
    assert res.status_code == 200
    assert all(item["status"] == "working" and item["assigned_to"] == ["Alice", "Bob"] for item in res.json())

    # Bulk done (gs_code is ignored in bulk)
    delivery_day = today_local().isoformat()
    done_res = client.post(
        "/api/orders/bulk-status",
        json={
            "ids": [o1["id"], o2["id"]],
            "status": "done",
            "delivery_date": delivery_day,
            "delivered_by": ["Bob"],
            "delivery_notes": "Dispatched together",
            "gs_code": "SHOULD-NOT-SET",
        },
        headers=auth,
    )
    assert done_res.status_code == 200
    assert all(
        item["status"] == "done"
        and item["delivered_by"] == ["Bob"]
        and item["delivery_notes"] == "Dispatched together"
        and item["gs_code"] == ""
        for item in done_res.json()
    )

    # Simulate legacy empty/NULL list values directly in SQL and confirm loading succeeds
    with SessionLocal() as db:
        db.execute(text("UPDATE orders SET assigned_to = '', delivered_by = NULL WHERE id = :id"), {"id": o1["id"]})
        db.commit()
    loaded = client.get("/api/orders/page", params={"status": "done"}, headers=auth).json()["items"]
    legacy_row = [item for item in loaded if item["id"] == o1["id"]][0]
    assert legacy_row["assigned_to"] == [] and legacy_row["delivered_by"] == []

    # Bulk delete moves safely to Trash
    del_res = client.post("/api/orders/bulk-delete", json={"ids": [o1["id"], o2["id"]]}, headers=auth)
    assert del_res.status_code == 200 and del_res.json() == {"deleted": 2}
    assert client.get("/api/orders", params={"status": "all"}, headers=auth).json() == []
    assert len(client.get("/api/trash", headers=auth).json()) == 2


def test_contacts_directory_and_useful_info(client, auth):
    c1 = client.post(
        "/api/contacts",
        json={"name": "  srihari   traders ", "phone": "+91 9849011223", "email": "orders@srihari.in", "address": "Benz Circle", "notes": "GST ready"},
        headers=auth,
    )
    assert c1.status_code == 201 and c1.json()["name"] == "Srihari Traders"
    cid = c1.json()["id"]

    client.post("/api/contacts", json={"name": "Balaji Jewellers", "phone": "9440177889"}, headers=auth)
    assert [c["name"] for c in client.get("/api/contacts", params={"q": "benz"}, headers=auth).json()] == ["Srihari Traders"]

    patched = client.patch(f"/api/contacts/{cid}", json={"phone": "9999988888", "notes": "Updated"}, headers=auth)
    assert patched.status_code == 200 and patched.json()["phone"] == "9999988888"
    assert client.delete(f"/api/contacts/{cid}", headers=auth).status_code == 204
    assert [c["name"] for c in client.get("/api/contacts", headers=auth).json()] == ["Balaji Jewellers"]

    # Useful info CRUD, HTML table search, sanitization, and pagination
    u1 = client.post(
        "/api/useful-info",
        json={
            "title": "Board Rates",
            "content_html": "<p>Bleed 0.5 cm</p><script>alert(1)</script><table><tr><td>Sunboard 5mm</td><td>48x96 in</td></tr></table>",
        },
        headers=auth,
    )
    assert u1.status_code == 201
    uid = u1.json()["id"]
    assert "<script>" not in u1.json()["content_html"]
    assert "Sunboard 5mm" in u1.json()["plain_text"]

    u2 = client.post("/api/useful-info", json={"title": "Courier Contacts", "content_html": "<p>Ramesh Van</p>"}, headers=auth)
    assert u2.status_code == 201

    search_hits = client.get("/api/useful-info", params={"q": "Sunboard"}, headers=auth).json()
    assert search_hits["total"] == 1 and search_hits["items"][0]["id"] == uid

    page1 = client.get("/api/useful-info", params={"page": 1, "page_size": 1}, headers=auth).json()
    assert page1["total"] == 2 and len(page1["items"]) == 1

    updated = client.patch(f"/api/useful-info/{uid}", json={"title": "Updated Board Rates"}, headers=auth)
    assert updated.status_code == 200 and updated.json()["title"] == "Updated Board Rates"
    assert client.delete(f"/api/useful-info/{uid}", headers=auth).status_code == 204
