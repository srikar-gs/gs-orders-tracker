import { useEffect, useId, useMemo, useRef, useState } from "react"
import { ChevronDown, ImagePlus, Plus, X } from "lucide-react"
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
    product_size: "",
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
  return {
    order_date: order.order_date,
    customer_name: order.customer_name,
    product_name: order.product_name || "",
    order_code: order.order_code || "",
    product_size: order.product_size,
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

function normalizeSize(value) {
  return value.trim().replace(/[×xX]/g, " X ").replace(/\s+/g, " ").replace(/\s*X\s*/g, " X ")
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
  const [queued, setQueued] = useState([])
  const [images, setImages] = useState([])
  const [queueEditIndex, setQueueEditIndex] = useState(null)
  const customerRef = useRef(null)
  const imageInputRef = useRef(null)

  const set = (key) => (valueOrEvent) =>
    setValues((v) => ({ ...v, [key]: valueOrEvent?.target ? valueOrEvent.target.value : valueOrEvent }))

  function payloadFromValues() {
    const customer = toTitleCase(values.customer_name)
    const quantity = Number.parseInt(values.quantity === "other" ? values.custom_quantity : values.quantity, 10)
    if (!customer) throw new Error("Enter the customer name.")
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Quantity must be 1 or more.")

    const payload = {
      order_date: values.order_date,
      customer_name: customer,
      product_name: toTitleCase(values.product_name),
      order_code: values.order_code.trim(),
      product_size: normalizeSize(values.product_size),
      uv: values.uv,
      order_type: values.order_type,
      adjustment_kind: values.order_type === "adjustment" ? values.adjustment_kind : "",
      priority: values.priority,
      color: values.color,
      quantity,
      eta: values.eta || null,
      details: combineNotes(values.details, values.order_type === "adjustment" ? values.adjustment_details : ""),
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
    setValues({ ...blank(), ...draft.payload, adjustment_details: splitNotes(draft.payload.details).adjustmentNotes, details: splitNotes(draft.payload.details).orderNotes })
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
    try {
      await onSubmit(editing ? { payload: current, images } : [...queued, { payload: current, images }])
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
    try {
      await onSubmit(queued)
      setQueued([])
      resetDraft()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const draftIsBlank = !values.customer_name.trim() && !values.product_name.trim() && !values.order_code.trim() && !values.product_size.trim() && !values.details.trim()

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

      <Field label="Product size (W × H) in CM" htmlFor={id("size")}>
        <Input id={id("size")} value={values.product_size} onChange={set("product_size")} onBlur={() => setValues((v) => ({ ...v, product_size: normalizeSize(v.product_size) }))} placeholder="e.g. 60 X 90" />
      </Field>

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

      <Field label="Reference images" htmlFor={id("images")}>
        <input ref={imageInputRef} id={id("images")} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="sr-only" onChange={(e) => setImages(Array.from(e.target.files || []))} />
        <label htmlFor={id("images")} className="flex min-h-24 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-4 text-sm font-medium text-primary transition-colors hover:bg-primary/10"><ImagePlus className="size-5" /> Upload reference images</label>
        {images.length > 0 && <div className="flex flex-wrap gap-2">{images.map((image, index) => <div key={`${image.name}-${index}`} className="flex items-center gap-2 rounded-md border bg-card px-2 py-1 text-xs"><span className="max-w-40 truncate">{image.name}</span><button type="button" aria-label={`Remove ${image.name}`} className="text-muted-foreground hover:text-destructive" onClick={() => setImages((items) => items.filter((_, i) => i !== index))}><X className="size-3.5" /></button></div>)}</div>}
      </Field>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!editing && queueEditIndex === null && <Button type="button" size="lg" variant="outline" onClick={addAnother} disabled={busy}><Plus /> Add another order</Button>}
      <Button type="submit" size="lg" disabled={busy}>{busy ? "Saving…" : queueEditIndex !== null ? "Update queued order" : queued.length ? draftIsBlank ? `Save ${queued.length} queued orders` : `Save ${queued.length + 1} orders` : submitLabel}</Button>
      {busy && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/35 p-4" role="status" aria-live="assertive"><div className="rounded-xl bg-card px-6 py-5 text-center shadow-xl"><div className="mx-auto mb-3 size-7 animate-spin rounded-full border-4 border-primary/25 border-t-primary" /><p className="font-medium">Saving order…</p><p className="mt-1 text-sm text-muted-foreground">Please wait.</p></div></div>}
    </form>
  )
}
