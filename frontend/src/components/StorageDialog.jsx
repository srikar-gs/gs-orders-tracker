import { useEffect, useState } from "react"
import { Archive, Database, Download, HardDrive, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api"
import { formatDay, todayISO } from "@/lib/format"

const GB = 1_000_000_000

function formatBytes(bytes) {
  if (bytes >= GB) return `${(bytes / GB).toFixed(2)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`
  return `${bytes} B`
}

function UsageCard({ title, icon: Icon, bytes, referenceBytes, partial, description, loading, children }) {
  const ratio = bytes == null || !referenceBytes ? null : bytes / referenceBytes
  const color = ratio >= 1 ? "bg-rose-500" : ratio >= 0.8 ? "bg-amber-500" : "bg-teal-600"
  return (
    <section className="grid content-start gap-2.5 rounded-xl border bg-slate-50 p-4">
      <h3 className="flex items-center gap-2 font-semibold"><Icon className="size-4 text-primary" />{title}</h3>
      <p aria-live="polite" className="text-xl font-semibold tabular-nums">
        {bytes != null ? `${partial ? "At least " : ""}${formatBytes(bytes)}` : loading ? "Measuring…" : "Unavailable"}
      </p>
      {ratio !== null && (
        <>
          <div role="meter" aria-label={`${title} usage against free reference`} aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.round(ratio * 100))} aria-valuetext={`${partial ? "At least " : ""}${Math.round(ratio * 100)}% of reference`}
            className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
          </div>
          {ratio >= 0.8 && <p className="text-xs font-semibold text-amber-900">Check your provider dashboard before adding more data.</p>}
        </>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
      {children}
    </section>
  )
}

export default function StorageDialog({ onClose, onOpenTrash, onOrdersChanged }) {
  const [usage, setUsage] = useState(null)
  const [bucket, setBucket] = useState(null)
  const [usageLoading, setUsageLoading] = useState(true)
  const [bucketLoading, setBucketLoading] = useState(true)
  const [usageError, setUsageError] = useState("")
  const [bucketError, setBucketError] = useState("")
  const [cutoff, setCutoff] = useState("")
  const [preview, setPreview] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  useEffect(() => {
    let cancelled = false
    api.storageUsage()
      .then(async (reading) => {
        if (cancelled) return
        setUsage(reading)
        setUsageLoading(false)
        if (!reading.r2_configured) return
        try {
          const result = await api.bucketUsage()
          if (!cancelled) setBucket(result)
        } catch (err) {
          if (!cancelled) setBucketError(err.message)
        }
      })
      .catch((err) => {
        if (!cancelled) setUsageError(err.status === 404
          ? "The backend is running an older version. Restart it to read storage usage."
          : err.message)
      })
      .finally(() => {
        if (!cancelled) {
          setUsageLoading(false)
          setBucketLoading(false)
        }
      })
    return () => { cancelled = true }
  }, [])

  async function run(key, action) {
    setBusy(key)
    setError("")
    setNotice("")
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy("")
    }
  }

  function refreshUsage() {
    return api.storageUsage().then(setUsage)
  }

  async function refreshBucket() {
    setBucketLoading(true)
    setBucketError("")
    try {
      setBucket(await api.bucketUsage())
    } catch (err) {
      setBucketError(err.message)
    } finally {
      setBucketLoading(false)
    }
  }

  function archive() {
    return run("archive", async () => {
      const result = await api.archiveCompleted(cutoff, preview.orders.map((order) => order.id))
      setNotice(`Moved ${result.moved} to Trash. You can restore them there.`)
      setConfirm(false)
      setPreview(null)
      await Promise.all([refreshUsage(), onOrdersChanged()])
    })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Storage & cleanup</DialogTitle>
          <DialogDescription>Check storage use and review old completed orders before clearing space.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <UsageCard title={usage?.postgres ? "Neon database" : "Order database"} icon={Database} bytes={usage?.database_bytes} loading={usageLoading}
            referenceBytes={usage?.postgres ? GB : null}
            description={usage?.postgres ? "Current database against Neon’s 1 GB Free plan reference. Check Neon for total project use across databases and branches." : usage ? "Local database size." : "Current database size."}>
            {usageError && <p role="alert" className="text-xs text-destructive">{usageError}</p>}
            {usage?.postgres && <a className="text-sm font-medium text-primary hover:underline" href="https://console.neon.tech/" target="_blank" rel="noreferrer">Open Neon dashboard</a>}
          </UsageCard>
          <UsageCard title="Cloudflare R2" icon={HardDrive} bytes={bucket?.bytes} referenceBytes={10 * GB} partial={bucket && !bucket.complete} loading={bucketLoading}
            description="Current bucket size compared with the 10 GB Standard storage reference. The free allowance is 10 GB-month across the account. Check Cloudflare for billing usage.">
            {bucket && <p className="text-xs text-muted-foreground">{bucket.objects.toLocaleString()} objects measured.{!bucket.complete && " Scan limit reached. Check Cloudflare for the total."}</p>}
            {usage?.r2_configured === false && <p className="text-xs text-amber-900">File storage is unavailable.</p>}
            {bucketError && <p role="alert" className="text-xs text-destructive">{bucketError}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" size="sm" disabled={Boolean(busy) || bucketLoading || !usage?.r2_configured} onClick={refreshBucket}>
                <RefreshCw className={bucketLoading ? "animate-spin" : ""} />{bucketLoading ? "Measuring…" : "Refresh bucket"}
              </Button>
              <a className="text-sm font-medium text-primary hover:underline" href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">Open Cloudflare dashboard</a>
            </div>
          </UsageCard>
        </div>

        <section className="grid gap-3 rounded-xl border p-4">
          <div>
            <h3 className="flex items-center gap-2 font-semibold"><Archive className="size-4 text-primary" /> Completed orders</h3>
            {usage && <p className="mt-1 text-sm text-muted-foreground">{usage.completed_orders.toLocaleString()} completed · {usage.active_orders.toLocaleString()} outside Trash · {usage.trash_orders.toLocaleString()} in Trash</p>}
          </div>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
            event.preventDefault()
            setConfirm(false)
            setPreview(null)
            void run("preview", async () => setPreview(await api.previewCleanup(cutoff)))
          }}>
            <label className="grid gap-1 text-sm font-medium">
              Ordered on or before
              <Input type="date" required max={todayISO()} value={cutoff} disabled={Boolean(busy) || !usage}
                onChange={(event) => { setCutoff(event.target.value); setPreview(null); setConfirm(false) }} />
            </label>
            <Button type="submit" variant="outline" disabled={Boolean(busy) || !usage}>{busy === "preview" ? "Checking…" : "Preview"}</Button>
          </form>
          {preview && (
            <div className="grid gap-3">
              <p className="text-sm">{preview.total.toLocaleString()} completed {preview.total === 1 ? "order matches" : "orders match"}.{preview.total > preview.orders.length && ` Review and move ${preview.orders.length} at a time.`}</p>
              {preview.orders.length > 0 && (
                <>
                  <ul className="max-h-40 divide-y overflow-auto rounded-lg border px-3 text-sm">
                    {preview.orders.map((order) => <li key={order.id} className="py-2 [overflow-wrap:anywhere]"><strong>{order.customer}</strong> · {order.product || "No product"} · {formatDay(order.date)}</li>)}
                  </ul>
                  <p className="text-xs text-muted-foreground">Excel exports order details. Download any reference files you need before permanently deleting them in Trash.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => run("export", async () => {
                      await api.exportExcel({ status: "finished", order_date_to: cutoff })
                      setNotice("Excel export downloaded.")
                    })}><Download />{busy === "export" ? "Preparing…" : "Export matching orders"}</Button>
                    <Button size="sm" disabled={Boolean(busy)} onClick={() => setConfirm(true)}>Move {preview.orders.length} to Trash</Button>
                  </div>
                  {confirm && (
                    <div className="grid gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                      <p>Move these {preview.orders.length} completed orders and their references to Trash?</p>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => setConfirm(false)}>Cancel</Button>
                        <Button size="sm" disabled={Boolean(busy)} onClick={archive}>{busy === "archive" ? "Moving…" : "Confirm move"}</Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground">Files still use space in Trash. Permanently delete reviewed orders there to release their file storage.</p>
          <div><Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={onOpenTrash}>Open Trash</Button></div>
        </section>
        {usage?.pending_files > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            <span>{usage.pending_files} storage objects pending deletion.</span>
            <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => run("retry", async () => {
              const result = await api.retryFileCleanup()
              await refreshUsage()
              if (result.removed_files) await refreshBucket()
              setNotice(`Removed ${result.removed_files} storage objects. ${result.pending_files} still pending.`)
            })}>{busy === "retry" ? "Retrying…" : "Retry file cleanup"}</Button>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm text-teal-800">{notice}</p>}
      </DialogContent>
    </Dialog>
  )
}
