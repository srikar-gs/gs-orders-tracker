import { useState } from "react"
import { CalendarDays, Download, FileSpreadsheet, SlidersHorizontal, Users } from "lucide-react"
import FilterCombobox from "@/components/FilterCombobox"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

export function emptyExportCriteria() {
  return { status: "all", q: "", customer: "", customer_exact: false, brand: "", brand_exact: false, product: "", product_exact: false, product_size: "", order_type: "", priority: "", color: "", quantity_min: "", quantity_max: "", order_date_from: "", order_date_to: "", eta_from: "", eta_to: "" }
}

function Field({ label, children }) {
  return <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-slate-700">{label}{children}</label>
}

const selectStyle = "h-9 w-full min-w-0 rounded-lg border bg-white px-3 text-sm"

export default function ExportDialog({ open, onOpenChange, values, onChange, customers, brands = [], products, onExport, busy }) {
  const [error, setError] = useState("")
  const set = (key) => (event) => onChange((current) => ({ ...current, [key]: event.target.value }))
  const close = (value) => { if (!value) setError(""); onOpenChange(value) }

  async function submit(event) {
    event.preventDefault()
    setError("")
    if (values.order_date_from && values.order_date_to && values.order_date_from > values.order_date_to) return setError("Order date From must be before To.")
    if (values.eta_from && values.eta_to && values.eta_from > values.eta_to) return setError("ETA From must be before To.")
    if (values.quantity_min && values.quantity_max && Number(values.quantity_min) > Number(values.quantity_max)) return setError("Quantity minimum must be at most the maximum.")
    try { await onExport(values) } catch (err) { setError(err.message) }
  }

  return <Dialog open={open} onOpenChange={close}><DialogContent className="sm:max-w-2xl"><DialogHeader><div className="mb-2 grid size-11 place-items-center rounded-xl bg-sky-100 text-primary"><FileSpreadsheet className="size-5" /></div><DialogTitle className="text-xl">Export worklist</DialogTitle><DialogDescription>Choose the orders to include. The file contains every matching order, not just this page.</DialogDescription></DialogHeader>
    <form onSubmit={submit} className="grid gap-4">
      <section className="grid gap-3 rounded-xl border bg-sky-50/60 p-4"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Users className="size-4 text-primary" /> Which orders?</h3><div className="grid gap-3 sm:grid-cols-2"><Field label="Status"><select className={selectStyle} value={values.status} onChange={set("status")}><option value="all">All orders</option><option value="pending">Pending</option><option value="working">Working</option><option value="hold">Hold</option><option value="due_today">Due today</option><option value="overdue">Overdue</option><option value="finished">Done</option></select></Field><FilterCombobox label="Customer" placeholder="All customers" options={customers} value={values.customer} onChange={(customer, selected) => onChange((current) => ({ ...current, customer, customer_exact: selected }))} /></div><label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={values.customer_exact} disabled={!values.customer} onChange={(event) => onChange((current) => ({ ...current, customer_exact: event.target.checked }))} className="accent-primary" /> Match the exact customer name</label><Field label="Search words (optional)"><Input value={values.q} onChange={set("q")} placeholder="Brand, product, code, notes…" /></Field></section>
      <section className="grid gap-3 rounded-xl border bg-white p-4"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><CalendarDays className="size-4 text-teal-600" /> Date range</h3><div className="grid gap-3 sm:grid-cols-2"><Field label="Order date from"><Input type="date" value={values.order_date_from} onChange={set("order_date_from")} /></Field><Field label="Order date to"><Input type="date" value={values.order_date_to} onChange={set("order_date_to")} /></Field><Field label="ETA from"><Input type="date" value={values.eta_from} onChange={set("eta_from")} /></Field><Field label="ETA to"><Input type="date" value={values.eta_to} onChange={set("eta_to")} /></Field></div></section>
      <details className="group rounded-xl border bg-white p-4" open={Boolean(values.brand || values.product || values.product_size || values.order_type || values.priority || values.color || values.quantity_min || values.quantity_max) || undefined}><summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-slate-800"><SlidersHorizontal className="size-4 text-amber-600" /> More filters <span className="ml-auto text-xs font-normal text-muted-foreground group-open:hidden">Show</span></summary><div className="mt-4 grid gap-3 sm:grid-cols-2"><FilterCombobox label="Brand" placeholder="Any brand" options={brands} value={values.brand} onChange={(brand, selected) => onChange((current) => ({ ...current, brand, brand_exact: selected }))} /><FilterCombobox label="Product" placeholder="Any product" options={products} value={values.product} onChange={(product, selected) => onChange((current) => ({ ...current, product, product_exact: selected }))} /><Field label="Size"><Input value={values.product_size} onChange={set("product_size")} placeholder="Any size" /></Field><Field label="Order type"><select className={selectStyle} value={values.order_type} onChange={set("order_type")}><option value="">All types</option><option value="new">New</option><option value="adjustment">Adjustment</option></select></Field><Field label="Priority"><select className={selectStyle} value={values.priority} onChange={set("priority")}><option value="">All priorities</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></Field><Field label="Print colors"><select className={selectStyle} value={values.color} onChange={set("color")}><option value="">All colors</option><option value="1 Col">1 Col</option><option value="2 Col">2 Col</option><option value="4 Col">4 Col</option></select></Field><div className="grid grid-cols-2 gap-2"><Field label="Qty from"><Input type="number" min="1" value={values.quantity_min} onChange={set("quantity_min")} /></Field><Field label="Qty to"><Input type="number" min="1" value={values.quantity_max} onChange={set("quantity_max")} /></Field></div></div></details>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"><Button variant="ghost" onClick={() => { onChange(emptyExportCriteria()); setError("") }} disabled={busy}>Clear selections</Button><div className="flex gap-2"><Button variant="outline" onClick={() => close(false)} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Download />}{busy ? "Preparing file…" : "Download Excel"}</Button></div></div>
    </form>
  </DialogContent></Dialog>
}
