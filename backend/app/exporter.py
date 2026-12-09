"""Excel export. Takes any objects with the Order attributes (no database needed)."""
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HEADERS = [
    ("S.No", 8), ("Date", 13), ("Customer", 28), ("Product", 22), ("Product code", 16), ("Size", 18), ("Color", 10),
    ("Priority", 10), ("UV", 6), ("Type", 12), ("Qty", 7), ("ETA", 13), ("Order notes", 45), ("Finished", 10),
    ("Entered by", 14), ("Brand", 20), ("Prices / Address / Logos", 38), ("Status", 12), ("Assigned to", 24),
    ("Working notes", 32), ("Hold reason", 32), ("Delivery date", 14), ("Delivered by", 24),
    ("Delivery notes", 32), ("GS Code", 14),
]

STATUS_LABELS = {
    "pending": "Pending",
    "working": "Working",
    "hold": "Hold",
    "done": "Done",
}


def build_workbook(orders) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Orders"
    ws.append([h for h, _ in HEADERS])

    header_fill = PatternFill("solid", fgColor="2B3A67")
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = header_fill
        cell.alignment = Alignment(vertical="center")

    for i, (_, width) in enumerate(HEADERS, start=1):
        ws.column_dimensions[get_column_letter(i)].width = width

    for serial, o in enumerate(orders, start=1):
        status_raw = getattr(o, "status", None) or ("done" if o.finished else "pending")
        assigned = ", ".join(getattr(o, "assigned_to", None) or [])
        delivered = ", ".join(getattr(o, "delivered_by", None) or [])
        ws.append([
            serial,
            o.order_date,
            o.customer_name,
            o.product_name,
            o.order_code,
            o.product_size,
            o.color,
            o.priority.title(),
            "Yes" if o.uv else "No",
            "Adjustment" if o.order_type == "adjustment" else "New",
            o.quantity,
            o.eta,
            o.details,
            "Yes" if o.finished else "No",
            o.created_by,
            getattr(o, "brand", "") or "",
            getattr(o, "prices_address_logos", "") or "",
            STATUS_LABELS.get(status_raw, status_raw.title()),
            assigned,
            getattr(o, "working_notes", "") or "",
            getattr(o, "hold_reason", "") or "",
            getattr(o, "delivery_date", None),
            delivered,
            getattr(o, "delivery_notes", "") or "",
            getattr(o, "gs_code", "") or "",
        ])

    for row in ws.iter_rows(min_row=2):
        row[1].number_format = "dd mmm yyyy"
        row[11].number_format = "dd mmm yyyy"
        row[21].number_format = "dd mmm yyyy"
        for idx in (12, 16, 19, 20, 23):
            row[idx].alignment = Alignment(wrap_text=True, vertical="top")

    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
