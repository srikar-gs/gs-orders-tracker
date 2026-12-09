import { useEffect, useMemo, useState } from "react"
import { ArchiveRestore, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatDay } from "@/lib/format"

function deletedWhen(iso) {
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
}

export default function TrashDialog({ open, onOpenChange, items, loading, page, pageCount, onPageChange, onRestore, onDeleteSelected }) {
  const [selected, setSelected] = useState(() => new Set())
  const [confirming, setConfirming] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  useEffect(() => {
    if (open) {
      setSelected(new Set())
      setConfirming("")
    }
  }, [open, page])

  useEffect(() => {
    if (open) {
      setError("")
      setNotice("")
    }
  }, [open])

  const selectedIds = useMemo(() => [...selected], [selected])
  const allSelected = items.length > 0 && selected.size === items.length

  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(items.map((item) => item.id)))
  }

  async function run(action) {
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const result = await action()
      if (result?.pending_files) setNotice(`${result.pending_files} storage objects are still queued. Retry them from Storage & cleanup.`)
      setConfirming("")
      setSelected(new Set())
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value) }}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <div className="mb-1 grid size-10 place-items-center rounded-full bg-amber-100 text-amber-800">
            <Trash2 className="size-5" />
          </div>
          <DialogTitle>Trash</DialogTitle>
          <DialogDescription>Deleted orders stay here until you restore or permanently remove them.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{notice}</p>}

        {loading ? (
          <div className="grid gap-2.5 py-4" role="status" aria-label="Loading deleted orders">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3 rounded-xl border p-3">
                <div className="grid flex-1 gap-2">
                  <div className="gs-skeleton h-4 w-44 rounded" />
                  <div className="gs-skeleton h-3 w-64 rounded" />
                </div>
                <div className="gs-skeleton h-8 w-20 rounded-md" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed py-10 text-center">
            <Trash2 className="mx-auto mb-3 size-6 text-muted-foreground" />
            <p className="text-sm font-medium">Trash is empty</p>
            <p className="mt-1 text-sm text-muted-foreground">Orders moved here can be restored at any time.</p>
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={busy || Boolean(confirming)} className="size-4 accent-primary" />
                Select this page ({items.length})
              </label>
              <div className="flex gap-2">
                {selected.size > 0 && (
                  <Button size="sm" variant="destructive" onClick={() => setConfirming("selected")} disabled={busy}>
                    Permanently delete ({selected.size})
                  </Button>
                )}
              </div>
            </div>

            {confirming && (
              <div className="flex flex-col gap-3 rounded-lg border border-red-200 bg-red-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-red-900">
                  Permanently delete {selected.size} selected {selected.size === 1 ? "order" : "orders"} and their reference files?
                </p>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setConfirming("")} disabled={busy}>Cancel</Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => run(() => onDeleteSelected(selectedIds))}
                  >
                    {busy ? "Deleting…" : "Delete forever"}
                  </Button>
                </div>
              </div>
            )}

            <div className="max-h-[50vh] overflow-y-auto rounded-xl border">
              <ul className="divide-y">
                {items.map((item) => (
                  <li key={item.id} className="flex gap-3 p-3">
                    <input
                      type="checkbox"
                      checked={selected.has(item.id)}
                      disabled={busy || Boolean(confirming)}
                      onChange={() => toggle(item.id)}
                      aria-label={`Select ${item.customer_name}'s order`}
                      className="mt-1 size-4 shrink-0 accent-primary"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <p className="font-medium">{item.customer_name}</p>
                        <p className="text-sm text-muted-foreground">{[item.product_name, item.product_size, item.color, `Qty ${item.quantity}`].filter(Boolean).join(" · ")}</p>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Order date {formatDay(item.order_date)} · Deleted {deletedWhen(item.deleted_at)} by {item.deleted_by || "Unknown"}
                        {item.attachment_count > 0 && ` · ${item.attachment_count} reference files`}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => run(() => onRestore(item.id))} disabled={busy}>
                      <ArchiveRestore /> Restore
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <Button size="sm" variant="outline" disabled={busy || page <= 1} onClick={() => run(() => onPageChange(page - 1))}>Previous</Button>
                <span>Page {page} of {pageCount}</span>
                <Button size="sm" variant="outline" disabled={busy || page >= pageCount} onClick={() => run(() => onPageChange(page + 1))}>Next</Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
