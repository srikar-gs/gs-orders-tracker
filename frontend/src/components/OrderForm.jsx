import { useEffect, useId, useMemo, useRef, useState } from "react"
import { ChevronDown, Eye, FileText, ImagePlus, Plus, X } from "lucide-react"
import AttachmentViewer from "@/components/AttachmentViewer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Segmented } from "@/components/ui/segmented"
import { Textarea } from "@/components/ui/textarea"
import { todayISO } from "@/lib/format"
import { combineNotes, splitNotes } from "@/lib/notes"

const UV_OPTIONS = [
  { value: false, label: "No UV" },
  { value: true, label: "UV", activeClassName: "bg-violet-600 text-white" },
]
const TYPE_OPTIONS = [
  { value: "new", label: "New" },
  { value: "adjustment", label: "Adjustment", activeClassName: "bg-amber-500 text-white" },
]
const STATUS_OPTIONS = [
  { value: false, label: "Pending" },
  { value: true, label: "Finished", activeClassName: "bg-emerald-600 text-white" },
]
const ALLOWED_FILE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf", "text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"])
const MAX_FILE_BYTES = 15 * 1024 * 1024

function toTitleCase(value) {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.slice(0, 1).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ")
}

function editDistance(a, b) {
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > 3) return 99
  const dp = Array.from({ length: m + 1 }, (_, i) => [i])
  for (let j = 1; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
  }
  return dp[m][n]
}

function findSimilarCustomer(input, customers) {
  const q = input.trim().toLowerCase()
  if (q.length < 2) return null
  const exact = customers.find((c) => c.toLowerCase() === q)
  if (exact) return null

  const compactQ = q.replace(/\s+/g, "")
  for (const c of customers) {
    const cl = c.toLowerCase()
    const compactC = cl.replace(/\s+/g, "")
    if (compactC === compactQ) return c
    if (cl.includes(q) || q.includes(cl)) return c
    if (editDistance(q, cl) <= 2 || editDistance(compactQ, compactC) <= 2) return c
  }
  return null
}

function blank() {
  return {
    order_date: todayISO(),
    customer_name: "",
    product_name: "",
    order_code: "",
    width_cm: "",
    height_cm: "",
    uv: false,
    order_type: "new",
    adjustment_kind: "",
    priority: "medium",
    color: "",
    quantity: "1",
    custom_quantity: "",
    eta: "",
    details: "",
    adjustment_details: "",
    finished: false,
  }
}

function fromOrder(order) {
  const { orderNotes, adjustmentNotes } = splitNotes(order.details)
  const legacyDimensions = /^\s*([\d.]+)\s*[×xX]\s*([\d.]+)/.exec(order.product_size || "")
  return {
    order_date: order.order_date,
    customer_name: order.customer_name,
    product_name: order.product_name || "",
    order_code: order.order_code || "",
    width_cm: order.width_cm ?? legacyDimensions?.[1] ?? "",
    height_cm: order.height_cm ?? legacyDimensions?.[2] ?? "",
    uv: order.uv,
    order_type: order.order_type,
    adjustment_kind: order.adjustment_kind || "",
    priority: order.priority || "medium",
    color: order.color || "",
    quantity: [1, 2, 4, 6, 10, 16].includes(order.quantity) ? String(order.quantity) : "other",
    custom_quantity: [1, 2, 4, 6, 10, 16].includes(order.quantity) ? "" : String(order.quantity),
    eta: order.eta || "",
    details: orderNotes,
    adjustment_details: adjustmentNotes,
    finished: order.finished,
  }
}

function Field({ label, htmlFor, className, children }) {
  return (
    <div className={`grid gap-2 ${className || ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}

function formatDimension(value) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? String(numeric) : ""
}

function FilePreview({ file, onRemove, onPreview, progress }) {
  const isImage = file.type.startsWith("image/")
  const [url, setUrl] = useState("")
  useEffect(() => {
    if (!isImage) return undefined
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file, isImage])
  return <div className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-2.5 text-xs shadow-xs">
    <button type="button" disabled={!onPreview} onClick={() => onPreview(file)} aria-label={`Preview ${file.name}`} className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-primary disabled:cursor-default">
      {isImage && url ? <img src={url} alt="" loading="lazy" className="size-14 object-cover" /> : <FileText className="size-6" />}
    </button>
    <div className="min-w-0 flex-1"><p className="truncate font-medium text-foreground" title={file.name}>{file.name}</p><p className="mt-0.5 text-muted-foreground">{file.type === "application/pdf" ? "PDF" : isImage ? "Image" : "File"} · {(file.size / 1024 / 1024).toFixed(1)} MB</p>{progress && <p className="mt-1 font-medium text-primary">{progress}</p>}</div>
    {onPreview && <button type="button" aria-label={`Preview ${file.name}`} onClick={() => onPreview(file)} className="rounded p-1 text-primary hover:bg-primary/10"><Eye className="size-4" /></button>}
    {onRemove && <button type="button" aria-label={`Remove ${file.name}`} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={onRemove}><X className="size-4" /></button>}
  </div>
}

function CustomerCombobox({ id, inputRef, value, onChange, customers }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    const onDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [])

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) => c.toLowerCase().includes(q))
  }, [value, customers])

  const similar = useMemo(() => findSimilarCustomer(value, customers), [value, customers])

  return (
    <div ref={containerRef} className="relative grid gap-1.5">
      <div className="relative">
        <Input
          id={id}
          ref={inputRef}
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            if (value.trim()) onChange(toTitleCase(value))
          }}
          placeholder="Select or type customer name"
          className="pr-20"
          autoComplete="off"
          required
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Browse saved customers"
          onClick={() => setOpen((v) => !v)}
          className="absolute top-1/2 right-2 inline-flex -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ChevronDown className="size-4" />
        </button>
      </div>

      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          className="absolute top-10 right-0 left-0 z-30 max-h-52 overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
        >
          <li className="px-2.5 py-1 text-xs font-medium text-muted-foreground">Saved customers</li>
          {filtered.map((name) => (
            <li key={name}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(name)
                  setOpen(false)
                }}
                className="w-full rounded-sm px-2.5 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground"
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {similar && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
          <span>
            Similar customer: <strong>{similar}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              onChange(similar)
              setOpen(false)
            }}
            className="shrink-0 font-semibold underline hover:no-underline"
          >
            Use this
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Used for both "new order" (no `initial`) and "edit order" (`initial` = the order).
 * `onSubmit(payload)` should return a promise; throw to show an error under the button.
 */
export default function OrderForm({ initial, customers = [], products = [], sizes = [], onSubmit, submitLabel = "Save order" }) {
  const uid = useId()
  const id = (name) => `${uid}-${name}`
  const editing = Boolean(initial)
  const [values, setValues] = useState(() => (initial ? fromOrder(initial) : blank()))
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(null)
  const [queued, setQueued] = useState([])
  const [images, setImages] = useState([])
  const [previewFile, setPreviewFile] = useState(null)
  const [queueEditIndex, setQueueEditIndex] = useState(null)
  const customerRef = useRef(null)
  const imageInputRef = useRef(null)

  const set = (key) => (valueOrEvent) =>
    setValues((v) => ({ ...v, [key]: valueOrEvent?.target ? valueOrEvent.target.value : valueOrEvent }))

  function payloadFromValues() {
    for (const file of images) {
      if (!ALLOWED_FILE_TYPES.has(file.type)) throw new Error(`${file.name}: choose an image, PDF, TXT, DOCX or XLSX file.`)
      if (!file.size || file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: files must be between 1 byte and 15 MB.`)
    }
    const customer = toTitleCase(values.customer_name)
    const quantity = Number.parseInt(values.quantity === "other" ? values.custom_quantity : values.quantity, 10)
    if (!customer) throw new Error("Enter the customer name.")
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Quantity must be 1 or more.")

    const width = values.width_cm === "" ? null : Number(values.width_cm)
    const height = values.height_cm === "" ? null : Number(values.height_cm)
    if ((width === null) !== (height === null) || (width !== null && (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0))) {
      throw new Error("Enter both width and height as positive centimetre measurements.")
    }
    const payload = {
      order_date: values.order_date,
      customer_name: customer,
      product_name: toTitleCase(values.product_name),
      order_code: values.order_code.trim(),
      product_size: width === null ? (editing && initial.width_cm == null ? initial.product_size : "") : `${formatDimension(width)} × ${formatDimension(height)} CM`,
      width_cm: width,
      height_cm: height,
      uv: values.uv,
      order_type: values.order_type,
      adjustment_kind: values.order_type === "adjustment" ? values.adjustment_kind : "",
      priority: values.priority,
      color: values.color,
      quantity,
      eta: values.eta || null,
      details: combineNotes(values.details, values.order_type === "adjustment" ? values.adjustment_details : ""),
    }
    if (editing && initial.width_cm == null && width === null) {
      delete payload.width_cm
      delete payload.height_cm
    }
    if (editing) payload.finished = values.finished
    return payload
  }

  function resetDraft() {
    setValues(blank())
    setImages([])
    if (imageInputRef.current) imageInputRef.current.value = ""
    if (window.matchMedia("(pointer: fine)").matches) customerRef.current?.focus()
  }

  function loadQueuedDraft(index) {
    const draft = queued[index]
    setValues(fromOrder({ ...draft.payload, finished: false }))
    setImages(draft.images)
    setQueueEditIndex(index)
    setError("")
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  function addAnother() {
    try {
      setError("")
      const draft = { payload: payloadFromValues(), images }
      setQueued((items) => queueEditIndex === null ? [...items, draft] : items.map((item, index) => index === queueEditIndex ? draft : item))
      setQueueEditIndex(null)
      resetDraft()
    } catch (err) {
      setError(err.message)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setError("")
    if (!editing && queueEditIndex === null && queued.length > 0 && !values.customer_name.trim()) {
      return saveQueuedOrders()
    }
    let current
    try {
      current = payloadFromValues()
    } catch (err) {
      setError(err.message)
      return
    }

    // Saving while a queued draft is open must update that draft, never create a duplicate order.
    if (!editing && queueEditIndex !== null) {
      setQueued((items) => items.map((item, index) => index === queueEditIndex ? { payload: current, images } : item))
      setQueueEditIndex(null)
      resetDraft()
      return
    }

    setBusy(true)
    setUploadProgress(null)
    try {
      await onSubmit(editing ? { payload: current, images } : [...queued, { payload: current, images }], setUploadProgress)
      if (!editing) {
        setQueued([])
        resetDraft()
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveQueuedOrders() {
    if (!queued.length) return
    setBusy(true)
    setError("")
    setUploadProgress(null)
    try {
      await onSubmit(queued, setUploadProgress)
      setQueued([])
      resetDraft()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const draftIsBlank = !values.customer_name.trim() && !values.product_name.trim() && !values.order_code.trim() && !values.width_cm && !values.height_cm && !values.details.trim()
  const uploadFiles = editing ? images : [...queued.flatMap((entry) => entry.images), ...images]

  return (
    <form onSubmit={submit} className="grid gap-4">
      {queued.length > 0 && !editing && (
        <div className="rounded-lg border bg-muted/40 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{queued.length} order{queued.length === 1 ? "" : "s"} queued</strong><div className="flex items-center gap-1">{queueEditIndex === null && <Button type="button" size="sm" onClick={saveQueuedOrders} disabled={busy}>Save {queued.length} queued order{queued.length === 1 ? "" : "s"}</Button>}<Button type="button" variant="ghost" size="sm" onClick={() => { setQueued([]); setQueueEditIndex(null) }}>Clear</Button></div></div>
          <ul className="mt-2 grid gap-2 text-muted-foreground">{queued.map((item, index) => <li key={index} className="flex items-center justify-between gap-2 rounded border bg-card px-2 py-1.5"><span className="truncate">{index + 1}. {item.payload.customer_name} · {item.payload.product_name || "No product"}</span><span className="flex shrink-0 gap-2"><button type="button" className="font-medium text-primary hover:underline" onClick={() => loadQueuedDraft(index)}>Edit</button><button type="button" className="font-medium text-destructive hover:underline" onClick={() => setQueued((items) => items.filter((_, i) => i !== index))}>Remove</button></span></li>)}</ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" htmlFor={id("date")}>
          <Input id={id("date")} type="date" value={values.order_date} onChange={set("order_date")} required />
        </Field>
        <Field label="ETA" htmlFor={id("eta")}>
          <Input id={id("eta")} type="date" value={values.eta} onChange={set("eta")} />
        </Field>
      </div>

      <Field label="Customer name" htmlFor={id("customer")}>
        <CustomerCombobox
          id={id("customer")}
          inputRef={customerRef}
          value={values.customer_name}
          onChange={set("customer_name")}
          customers={customers}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Product name" htmlFor={id("product")}>
          <Input id={id("product")} value={values.product_name} onChange={set("product_name")} onBlur={() => setValues((v) => ({ ...v, product_name: toTitleCase(v.product_name) }))} placeholder="e.g. Visiting cards" />
        </Field>
        <Field label="Code (optional)" htmlFor={id("code")}>
          <Input id={id("code")} value={values.order_code} onChange={set("order_code")} placeholder="e.g. JOB-024" />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3">
        {editing && initial.width_cm == null && initial.product_size && <p className="col-span-2 text-xs text-muted-foreground">Existing size: <strong>{initial.product_size}</strong>. Add centimetre measurements to replace it.</p>}
        <Field label="Width (CM)" htmlFor={id("width")}>
          <Input id={id("width")} type="number" min="0.01" step="0.01" inputMode="decimal" value={values.width_cm} onChange={set("width_cm")} placeholder="e.g. 60" />
        </Field>
        <Field label="Height (CM)" htmlFor={id("height")}>
          <Input id={id("height")} type="number" min="0.01" step="0.01" inputMode="decimal" value={values.height_cm} onChange={set("height_cm")} placeholder="e.g. 90" />
        </Field>
        <p className="col-span-2 text-xs text-muted-foreground">Measurements are stored in centimetres. Leave both blank only when no dimensions apply.</p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Field label="Quantity" htmlFor={id("qty")}>
          <select id={id("qty")} value={values.quantity} onChange={set("quantity")} className="h-9 rounded-md border bg-card px-3 text-sm">
            {[1, 2, 4, 6, 10, 16].map((quantity) => <option key={quantity} value={quantity}>{quantity}</option>)}<option value="other">Other…</option>
          </select>
        </Field>
        <Field label="Priority" htmlFor={id("priority")}>
          <select id={id("priority")} value={values.priority} onChange={set("priority")} className="h-9 rounded-md border bg-card px-3 text-sm">
            <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
          </select>
        </Field>
        <Field label="Print colors" htmlFor={id("color")}>
          <select id={id("color")} value={values.color} onChange={set("color")} className="h-9 rounded-md border bg-card px-3 text-sm">
            <option value="">Select</option><option value="1 Col">1 Col</option><option value="2 Col">2 Col</option><option value="4 Col">4 Col</option>
          </select>
        </Field>
      </div>

      {values.quantity === "other" && <Field label="Custom quantity" htmlFor={id("custom-qty")}><Input id={id("custom-qty")} type="number" min="1" inputMode="numeric" value={values.custom_quantity} onChange={set("custom_quantity")} placeholder="Enter quantity" /></Field>}

      <div className="grid grid-cols-2 gap-3">
        <Field label="UV">
          <Segmented label="UV" value={values.uv} onChange={set("uv")} options={UV_OPTIONS} />
        </Field>
        <Field label="Type" className="col-span-2">
          <Segmented label="Order type" value={values.order_type} onChange={set("order_type")} options={TYPE_OPTIONS} />
        </Field>
      </div>

      {editing && (
        <Field label="Status">
          <Segmented label="Status" value={values.finished} onChange={set("finished")} options={STATUS_OPTIONS} />
        </Field>
      )}

      {values.order_type === "adjustment" ? (
        <div className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
          <div>
            <Label htmlFor={id("adjustment-kind")}>Adjustment option</Label>
            <select id={id("adjustment-kind")} value={values.adjustment_kind} onChange={set("adjustment_kind")} className="mt-2 h-9 w-full rounded-md border bg-card px-3 text-sm">
              <option value="">Choose an option</option><option value="reprint">Reprint</option><option value="modification">Modification</option>
            </select>
            <Label className="mt-3" htmlFor={id("adjustment-details")}>Adjustment notes</Label>
            <p className="mt-1 text-xs text-amber-900/75">Describe what changed, such as a correction, replacement, or extra work.</p>
          </div>
          <Textarea
            id={id("adjustment-details")}
            rows={3}
            value={values.adjustment_details}
            onChange={set("adjustment_details")}
            placeholder="e.g. Replace 20 cards with the corrected phone number"
          />
        </div>
      ) : null}

      <Field label="Order notes" htmlFor={id("details")}>
        <Textarea id={id("details")} rows={3} value={values.details} onChange={set("details")} placeholder="Optional notes for this order" />
      </Field>

      <Field label="Reference images & files" htmlFor={id("images")}>
        <input ref={imageInputRef} id={id("images")} type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,.docx,.xlsx" multiple className="sr-only" onChange={(e) => { setImages((items) => [...items, ...Array.from(e.target.files || [])]); e.target.value = "" }} />
        <label htmlFor={id("images")} className="flex min-h-24 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-4 text-sm font-medium text-primary transition-colors hover:bg-primary/10"><ImagePlus className="size-5" /> Add reference images or files</label>
        <p className="text-xs text-muted-foreground">JPG, PNG, WebP, GIF, PDF, TXT, DOCX or XLSX — up to 15 MB each.</p>
        {images.length > 0 && !busy && <div className="grid gap-2">{images.map((image, index) => <FilePreview key={`${image.name}-${image.lastModified}-${index}`} file={image} onPreview={(file) => setPreviewFile({ file })} onRemove={() => setImages((items) => items.filter((_, i) => i !== index))} />)}</div>}
      </Field>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!editing && queueEditIndex === null && <Button type="button" size="lg" variant="outline" onClick={addAnother} disabled={busy}><Plus /> Add another order</Button>}
      <Button type="submit" size="lg" disabled={busy}>{busy ? "Saving…" : queueEditIndex !== null ? "Update queued order" : queued.length ? draftIsBlank ? `Save ${queued.length} queued orders` : `Save ${queued.length + 1} orders` : submitLabel}</Button>
      {busy && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40 p-4" role="status" aria-live="assertive"><div className="w-full max-w-md rounded-2xl bg-card p-5 shadow-2xl"><div className="flex items-center gap-3"><div className="size-7 shrink-0 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" /><div><p className="font-semibold">{uploadProgress ? `Uploading file ${uploadProgress.current} of ${uploadProgress.total}` : "Saving your order"}</p><p className="text-sm text-muted-foreground">{uploadProgress ? "Each reference is processed separately." : "Creating the order record…"}</p></div></div>{uploadProgress && <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${uploadProgress.percent}%` }} /></div>}{uploadFiles.length > 0 && <div className="mt-4 max-h-72 space-y-2 overflow-y-auto border-t pt-3">{uploadFiles.map((file, index) => <FilePreview key={`${file.name}-${file.lastModified}-${index}`} file={file} progress={uploadProgress ? index + 1 === uploadProgress.current ? `${uploadProgress.percent}% uploaded` : index + 1 < uploadProgress.current ? "Processed" : "Waiting" : "Waiting to upload"} />)}</div>}</div></div>}
      <AttachmentViewer attachment={previewFile} onClose={() => setPreviewFile(null)} />
    </form>
  )
}
