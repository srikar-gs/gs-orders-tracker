import { useRef, useState } from "react"
import { CalendarDays, Check, Clock3, FileText, Image as ImageIcon, Package, PauseCircle, Pencil, Printer, Trash2, Wrench } from "lucide-react"
import AttachmentViewer from "@/components/AttachmentViewer"
import OrderForm from "@/components/OrderForm"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatBoardSize, formatDay, formatPrintSize } from "@/lib/format"
import { splitNotes } from "@/lib/notes"

function Info({ label, value }) {
  return (
    <div className="min-w-0 border-b border-slate-100 py-2.5 last:border-0">
      <dt className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-foreground">{value || "—"}</dd>
    </div>
  )
}

function NotesCard({ title, text }) {
  return (
    <section className="min-w-0 rounded-xl border bg-white p-4 shadow-xs">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{text || "No notes added."}</p>
    </section>
  )
}

function ReferenceCard({ file, onPreview }) {
  const isImage = file.is_image
  return (
    <button
      type="button"
      onClick={() => onPreview(file)}
      className="group flex min-w-0 items-center gap-3 rounded-xl border bg-white p-2.5 text-left shadow-xs transition-all hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-primary">
        {isImage ? (
          <img src={file.thumbnail_url} alt="" loading="lazy" decoding="async" className="size-16 object-cover transition-transform group-hover:scale-105" />
        ) : (
          <FileText className="size-7" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold" title={file.original_name}>{file.original_name}</span>
        <span className="mt-1 block text-xs text-muted-foreground">
          {isImage ? "Image" : file.content_type === "application/pdf" ? "PDF document" : "Reference file"} · {(file.size / 1024 / 1024).toFixed(1)} MB
        </span>
        <span className="mt-1 block text-xs font-medium text-primary">Preview ↗</span>
      </span>
    </button>
  )
}

const STATUS_META = {
  pending: { label: "Pending", icon: Clock3, pill: "bg-white/15 text-white" },
  working: { label: "Working", icon: Wrench, pill: "bg-indigo-100 text-indigo-900" },
  hold: { label: "Hold", icon: PauseCircle, pill: "bg-amber-100 text-amber-900" },
  done: { label: "Done", icon: Check, pill: "bg-emerald-100 text-emerald-800" },
}

export default function OrderDetailDialog({ order, open, onOpenChange, customers, brands = [], onSave, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editDirty, setEditDirty] = useState(false)
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState(null) // "closeDialog" | "backToView"
  const [previewIndex, setPreviewIndex] = useState(null)
  const editFormRef = useRef(null)
  const afterSaveIntentRef = useRef(null)

  if (!order) return null

  const { orderNotes, adjustmentNotes } = splitNotes(order.details)
  const dimensions = formatPrintSize(order)
  const initials = order.customer_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()
  const priorityStyle = order.priority === "high" ? "bg-rose-100 text-rose-800" : order.priority === "low" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
  const statusKey = order.status || (order.finished ? "done" : "pending")
  const statusInfo = STATUS_META[statusKey] || STATUS_META.pending
  const StatusIcon = statusInfo.icon

  function requestCloseOrBack(action) {
    if (saving) return
    if (editing && editDirty) {
      setPendingAction(action)
      setConfirmCloseOpen(true)
      return
    }
    if (action === "backToView") {
      setEditing(false)
      setEditDirty(false)
    } else {
      setEditing(false)
      setEditDirty(false)
      setPreviewIndex(null)
      onOpenChange(false)
    }
  }

  function handleDialogOpenChange(value) {
    if (value) {
      onOpenChange(true)
      return
    }
    requestCloseOrBack("closeDialog")
  }

  function discardEdits() {
    setConfirmCloseOpen(false)
    setEditDirty(false)
    if (pendingAction === "backToView") {
      setEditing(false)
    } else {
      setEditing(false)
      setPreviewIndex(null)
      onOpenChange(false)
    }
    setPendingAction(null)
  }

  function confirmSaveAndProceed() {
    afterSaveIntentRef.current = pendingAction || "closeDialog"
    setConfirmCloseOpen(false)
    editFormRef.current?.requestSubmit()
  }

  async function save(entry, reportProgress) {
    setSaving(true)
    try {
      const result = await onSave(entry, reportProgress)
      if (!result.failures.length) {
        setEditDirty(false)
        setEditing(false)
        if (afterSaveIntentRef.current === "closeDialog") {
          setPreviewIndex(null)
          onOpenChange(false)
        }
        afterSaveIntentRef.current = null
      }
      return result
    } catch (err) {
      afterSaveIntentRef.current = null
      throw err
    } finally {
      setSaving(false)
    }
  }

  const attachments = order.attachments || []

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="p-0 sm:max-w-4xl" closeClassName="text-white">
          <div className="min-w-0">
            <div className="rounded-t-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-800 px-5 py-5 text-white sm:px-7">
              <DialogHeader>
                <div className="flex items-start gap-3">
                  <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/15 text-sm font-bold ring-1 ring-white/25">{initials}</div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold tracking-wider text-indigo-200 uppercase">Order {order.id}</p>
                    <DialogTitle className="mt-1 text-xl leading-tight sm:text-2xl">
                      {editing ? "Edit order" : order.customer_name}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-indigo-100/80">
                      {[order.brand, order.product_name || "Product not specified", order.order_code].filter(Boolean).join(" · ")}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              {!editing && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${statusInfo.pill}`}>
                      <StatusIcon className="size-3.5" />
                      {statusInfo.label}
                    </span>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${priorityStyle}`}>
                      {order.priority} priority
                    </span>
                    <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium capitalize text-white">
                      {order.order_type}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                      <Pencil /> Edit
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => onDelete(order)}>
                      <Trash2 /> Delete
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {editing ? (
              <div className="mx-auto max-w-2xl p-5 sm:p-7">
                <Button
                  variant="ghost"
                  size="sm"
                  className="mb-4"
                  disabled={saving}
                  onClick={() => requestCloseOrBack("backToView")}
                >
                  ← Back to details
                </Button>
                <OrderForm
                  key={order.id}
                  initial={order}
                  customers={customers}
                  brands={brands}
                  onSubmit={save}
                  onDirtyChange={setEditDirty}
                  formRef={editFormRef}
                  submitLabel="Save changes"
                />
              </div>
            ) : (
              <div className="grid gap-4 bg-slate-50/70 p-4 sm:p-6">
                <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
                  <section className="rounded-xl border bg-white p-4 shadow-xs">
                    <h3 className="flex items-center gap-2 border-b pb-3 text-sm font-semibold">
                      <Package className="size-4 text-primary" /> Order details
                    </h3>
                    <dl className="grid grid-cols-2 gap-x-4">
                      <Info label="Customer" value={order.customer_name} />
                      <Info label="Product code" value={order.order_code} />
                      <Info label="Brand" value={order.brand} />
                      <Info label="Product" value={order.product_name} />
                      <Info label="Print dimensions" value={dimensions} />
                      <Info label="Board size" value={formatBoardSize(order)} />
                      <Info label="Quantity" value={order.quantity} />
                      <Info label="Type" value={order.order_type === "adjustment" ? `Adjustment${order.adjustment_kind ? ` · ${order.adjustment_kind}` : ""}` : "New order"} />
                    </dl>
                  </section>

                  <div className="grid gap-4">
                    <section className="rounded-xl border bg-white p-4 shadow-xs">
                      <h3 className="flex items-center gap-2 border-b pb-3 text-sm font-semibold">
                        <CalendarDays className="size-4 text-primary" /> Schedule &amp; workflow
                      </h3>
                      <dl className="grid grid-cols-2 gap-x-4">
                        <Info label="Ordered" value={formatDay(order.order_date)} />
                        <Info label="Due" value={order.eta ? formatDay(order.eta) : null} />
                        <Info label="Status" value={statusInfo.label} />
                        <Info label="Entered by" value={order.created_by} />
                        {statusKey === "done" && (
                          <>
                            <Info label="Delivery date" value={order.delivery_date ? formatDay(order.delivery_date) : null} />
                            <Info label="GS Code" value={order.gs_code} />
                          </>
                        )}
                      </dl>
                    </section>

                    <section className="rounded-xl border bg-white p-4 shadow-xs">
                      <h3 className="flex items-center gap-2 border-b pb-3 text-sm font-semibold">
                        <Printer className="size-4 text-primary" /> Production
                      </h3>
                      <dl className="grid grid-cols-3 gap-x-3">
                        <Info label="Priority" value={<span className="capitalize">{order.priority}</span>} />
                        <Info label="Colors" value={order.color} />
                        <Info label="UV" value={order.uv ? "Yes" : "No"} />
                      </dl>
                    </section>
                  </div>
                </div>

                {order.prices_address_logos && (
                  <NotesCard key={`${order.id}-prices`} title="Prices / Address / Logos" text={order.prices_address_logos} />
                )}

                <div className={`grid gap-4 ${order.order_type === "adjustment" ? "sm:grid-cols-2" : ""}`}>
                  <NotesCard key={`${order.id}-notes`} title="Order notes" text={orderNotes} />
                  {order.order_type === "adjustment" && (
                    <NotesCard key={`${order.id}-adjustment`} title="Adjustment details" text={adjustmentNotes} />
                  )}
                </div>

                {(order.assigned_to?.length > 0 || order.working_notes) && (
                  <section className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-xs">
                    <h3 className="mb-2 text-sm font-semibold text-indigo-950">Working assignment</h3>
                    {order.assigned_to?.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {order.assigned_to.map((name) => (
                          <span key={name} className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-900">
                            {name}
                          </span>
                        ))}
                      </div>
                    )}
                    {order.working_notes && <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{order.working_notes}</p>}
                  </section>
                )}

                {order.hold_reason && (
                  <NotesCard key={`${order.id}-hold`} title="Hold reason" text={order.hold_reason} />
                )}

                {(order.delivered_by?.length > 0 || order.delivery_notes) && (
                  <section className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
                    <h3 className="mb-2 text-sm font-semibold text-emerald-950">Delivery details</h3>
                    {order.delivered_by?.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {order.delivered_by.map((name) => (
                          <span key={name} className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                            {name}
                          </span>
                        ))}
                      </div>
                    )}
                    {order.delivery_notes && <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{order.delivery_notes}</p>}
                  </section>
                )}
              </div>
            )}

            <div className="bg-slate-50/70 px-4 pb-4 sm:px-6 sm:pb-6">
              <section className="rounded-xl border bg-white p-4 shadow-xs">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <ImageIcon className="size-4 text-primary" /> Reference images &amp; files
                  </h3>
                  <span className="text-xs text-muted-foreground">{attachments.length} attached</span>
                </div>
                {attachments.length ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {attachments.map((file, idx) => (
                      <ReferenceCard key={file.id} file={file} onPreview={() => setPreviewIndex(idx)} />
                    ))}
                  </div>
                ) : (
                  <p className="rounded-lg border border-dashed bg-slate-50 px-4 py-6 text-center text-sm text-muted-foreground">
                    No references attached to this order.
                  </p>
                )}
              </section>
            </div>
          </div>
          <AttachmentViewer
            attachments={previewIndex !== null ? attachments : []}
            initialIndex={previewIndex ?? 0}
            onClose={() => setPreviewIndex(null)}
          />
        </DialogContent>
      </Dialog>

      {/* Adobe-style Save Changes Prompt when closing with unsaved edits */}
      <Dialog open={confirmCloseOpen} onOpenChange={(v) => !v && setConfirmCloseOpen(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save changes to this order?</DialogTitle>
            <DialogDescription>
              You made changes to <strong>{order.customer_name}</strong> before closing. Save your edits now, or discard them?
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setConfirmCloseOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={discardEdits}>
              No (Discard)
            </Button>
            <Button type="button" onClick={confirmSaveAndProceed}>
              Yes (Save changes)
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
