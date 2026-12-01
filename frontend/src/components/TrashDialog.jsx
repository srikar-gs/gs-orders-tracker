import { useEffect, useMemo, useState } from "react"
import { ArchiveRestore, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatDay } from "@/lib/format"

function deletedWhen(iso) {
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
}

export default function TrashDialog({ open, onOpenChange, items, loading, onRestore, onDeleteSelected, onClearAll }) {
  const [selected, setSelected] = useState(() => new Set())
  const [confirming, setConfirming] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setSelected(new Set())
      setConfirming("")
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
    try {
      await action()
      setConfirming("")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <div className="mb-1 grid size-10 place-items-center rounded-full bg-amber-100 text-amber-800">
            <Trash2 className="size-5" />
          </div>
          <DialogTitle>Trash</DialogTitle>
          <DialogDescription>Deleted orders stay here until you restore or permanently remove them.</DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Loading deleted orders…</p>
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
                <input type="checkbox" checked={allSelected} onChange={toggleAll} className="size-4 accent-primary" />
                Select all ({items.length})
              </label>
              <div className="flex gap-2">
                {selected.size > 0 && (
                  <Button size="sm" variant="destructive" onClick={() => setConfirming("selected")} disabled={busy}>
                    Permanently delete ({selected.size})
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setConfirming("all")} disabled={busy}>
                  Clear all
                </Button>
              </div>
            </div>

            {confirming && (
              <div className="flex flex-col gap-3 rounded-lg border border-red-200 bg-red-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-red-900">
                  {confirming === "all" ? "Permanently delete every order in Trash?" : `Permanently delete ${selected.size} selected order${selected.size === 1 ? "" : "s"}?`}
                </p>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setConfirming("")} disabled={busy}>Cancel</Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => run(() => (confirming === "all" ? onClearAll() : onDeleteSelected(selectedIds)))}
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
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => run(() => onRestore(item.id))} disabled={busy}>
                      <ArchiveRestore /> Restore
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
