"""Excel export. Takes any objects with the Order attributes (no database needed)."""
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HEADERS = [
    ("Date", 13), ("Customer", 28), ("Product", 22), ("Size", 18), ("Price", 12), ("UV", 6), ("Type", 12),
    ("Qty", 7), ("ETA", 13), ("Details", 45), ("Finished", 10), ("Entered by", 14),
]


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

    for o in orders:
        ws.append([
            o.order_date,
            o.customer_name,
            o.product_name,
            o.product_size,
            o.price,
            "Yes" if o.uv else "No",
            "Adjustment" if o.order_type == "adjustment" else "New",
            o.quantity,
            o.eta,
            o.details,
            "Yes" if o.finished else "No",
            o.created_by,
        ])

    for row in ws.iter_rows(min_row=2):
        row[0].number_format = "dd mmm yyyy"
        row[4].number_format = "#,##0.00"
        row[8].number_format = "dd mmm yyyy"
        row[9].alignment = Alignment(wrap_text=True, vertical="top")

    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
