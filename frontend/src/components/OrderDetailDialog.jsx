import { useState } from "react"
import { CalendarDays, Check, Clock3, FileText, Image as ImageIcon, Package, Pencil, Printer, Trash2 } from "lucide-react"
import AttachmentViewer from "@/components/AttachmentViewer"
import OrderForm from "@/components/OrderForm"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatBoardSize, formatDay } from "@/lib/format"
import { splitNotes } from "@/lib/notes"

function Info({ label, value }) {
  return <div className="min-w-0 border-b border-slate-100 py-2.5 last:border-0"><dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{label}</dt><dd className="mt-1 break-words text-sm font-medium text-foreground">{value || "—"}</dd></div>
}

function NotesCard({ title, text }) {
  const [expanded, setExpanded] = useState(false)
  return <section className="min-w-0 rounded-xl border bg-white p-4 shadow-xs">
    <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{title}</h3>{text?.length > 100 && <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => setExpanded((value) => !value)}>{expanded ? "Show less" : "Read full notes"}</button>}</div>
    <p className={`${expanded ? "max-h-72 overflow-y-auto" : "line-clamp-5"} whitespace-pre-wrap break-words text-sm leading-6 text-slate-600`}>{text || "No notes added."}</p>
  </section>
}

function ReferenceCard({ file, onPreview }) {
  const isImage = file.is_image
  return <button type="button" onClick={() => onPreview(file)} className="group flex min-w-0 items-center gap-3 rounded-xl border bg-white p-2.5 text-left shadow-xs transition-all hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-primary">
      {isImage ? <img src={file.thumbnail_url} alt="" loading="lazy" decoding="async" className="size-16 object-cover transition-transform group-hover:scale-105" /> : <FileText className="size-7" />}
    </span>
    <span className="min-w-0"><span className="block truncate text-sm font-semibold" title={file.original_name}>{file.original_name}</span><span className="mt-1 block text-xs text-muted-foreground">{isImage ? "Image" : file.content_type === "application/pdf" ? "PDF document" : "Reference file"} · {(file.size / 1024 / 1024).toFixed(1)} MB</span><span className="mt-1 block text-xs font-medium text-primary">Preview ↗</span></span>
  </button>
}

export default function OrderDetailDialog({ order, open, onOpenChange, customers, products, sizes, onSave, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState(null)
  if (!order) return null

  const { orderNotes, adjustmentNotes } = splitNotes(order.details)
  const dimensions = order.width_cm && order.height_cm ? `${order.width_cm} × ${order.height_cm} CM` : order.product_size
  const initials = order.customer_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()
  const priorityStyle = order.priority === "high" ? "bg-rose-100 text-rose-800" : order.priority === "low" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
  function close(value) {
    if (!value && saving) return
    if (!value) {
      setEditing(false)
      setPreview(null)
    }
    onOpenChange(value)
  }

  async function save(entry, reportProgress) {
    setSaving(true)
    try {
      const result = await onSave(entry, reportProgress)
      if (!result.failures.length) setEditing(false)
      return result
    } finally {
      setSaving(false)
    }
  }

  return <Dialog open={open} onOpenChange={close}>
    <DialogContent className="p-0 sm:max-w-4xl" closeClassName="text-white">
      <div className="min-w-0">
        <div className="rounded-t-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-800 px-5 py-5 text-white sm:px-7">
          <DialogHeader>
            <div className="flex items-start gap-3">
              <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/15 text-sm font-bold ring-1 ring-white/25">{initials}</div>
              <div className="min-w-0 flex-1"><p className="text-xs font-semibold tracking-wider text-indigo-200 uppercase">Order #{order.id}</p><DialogTitle className="mt-1 text-xl leading-tight sm:text-2xl">{editing ? "Edit order" : order.customer_name}</DialogTitle><DialogDescription className="mt-1 text-indigo-100/80">{order.product_name || "Product not specified"}{order.order_code && ` · ${order.order_code}`}</DialogDescription></div>
            </div>
          </DialogHeader>
          {!editing && <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2"><span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${order.finished ? "bg-emerald-100 text-emerald-800" : "bg-white/15 text-white"}`}>{order.finished ? <Check className="size-3.5" /> : <Clock3 className="size-3.5" />}{order.finished ? "Done" : "Pending"}</span><span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${priorityStyle}`}>{order.priority} priority</span><span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium capitalize text-white">{order.order_type}</span></div><div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setEditing(true)}><Pencil /> Edit</Button><Button size="sm" variant="destructive" onClick={() => onDelete(order)}><Trash2 /> Delete</Button></div></div>}
        </div>

        {editing ? (
          <div className="mx-auto max-w-2xl p-5 sm:p-7">
            <Button variant="ghost" size="sm" className="mb-4" disabled={saving} onClick={() => setEditing(false)}>← Back to details</Button>
            <OrderForm key={order.id} initial={order} customers={customers} products={products} sizes={sizes} onSubmit={save} submitLabel="Save changes" />
          </div>
        ) : <div className="grid gap-4 bg-slate-50/70 p-4 sm:p-6">
          <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
            <section className="rounded-xl border bg-white p-4 shadow-xs"><h3 className="flex items-center gap-2 border-b pb-3 text-sm font-semibold"><Package className="size-4 text-primary" /> Order details</h3><dl className="grid grid-cols-2 gap-x-4"><Info label="Customer" value={order.customer_name} /><Info label="Product" value={order.product_name} /><Info label="Order code" value={order.order_code} /><Info label="Type" value={order.order_type === "adjustment" ? `Adjustment${order.adjustment_kind ? ` · ${order.adjustment_kind}` : ""}` : "New order"} /><Info label="Print dimensions" value={dimensions} /><Info label="Board size" value={formatBoardSize(order)} /><Info label="Quantity" value={order.quantity} /></dl></section>
            <div className="grid gap-4"><section className="rounded-xl border bg-white p-4 shadow-xs"><h3 className="flex items-center gap-2 border-b pb-3 text-sm font-semibold"><CalendarDays className="size-4 text-primary" /> Schedule</h3><dl className="grid grid-cols-2 gap-x-4"><Info label="Ordered" value={formatDay(order.order_date)} /><Info label="Due" value={order.eta ? formatDay(order.eta) : null} /><Info label="Status" value={order.finished ? "Done" : "Pending"} /><Info label="Entered by" value={order.created_by} /></dl></section><section className="rounded-xl border bg-white p-4 shadow-xs"><h3 className="flex items-center gap-2 border-b pb-3 text-sm font-semibold"><Printer className="size-4 text-primary" /> Production</h3><dl className="grid grid-cols-3 gap-x-3"><Info label="Priority" value={<span className="capitalize">{order.priority}</span>} /><Info label="Colors" value={order.color} /><Info label="UV" value={order.uv ? "Yes" : "No"} /></dl></section></div>
          </div>
          <div className={`grid gap-4 ${order.order_type === "adjustment" ? "sm:grid-cols-2" : ""}`}><NotesCard key={`${order.id}-notes`} title="Order notes" text={orderNotes} />{order.order_type === "adjustment" && <NotesCard key={`${order.id}-adjustment`} title="Adjustment details" text={adjustmentNotes} />}</div>
        </div>}
        <div className="bg-slate-50/70 px-4 pb-4 sm:px-6 sm:pb-6">
          <section className="rounded-xl border bg-white p-4 shadow-xs"><div className="mb-3 flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold"><ImageIcon className="size-4 text-primary" /> Reference images & files</h3><span className="text-xs text-muted-foreground">{order.attachments?.length || 0} attached</span></div>{order.attachments?.length ? <div className="grid gap-2 sm:grid-cols-2">{order.attachments.map((file) => <ReferenceCard key={file.id} file={file} onPreview={setPreview} />)}</div> : <p className="rounded-lg border border-dashed bg-slate-50 px-4 py-6 text-center text-sm text-muted-foreground">No references attached to this order.</p>}</section>
        </div>
      </div>
      <AttachmentViewer attachment={preview} onClose={() => setPreview(null)} />
    </DialogContent>
  </Dialog>
}
