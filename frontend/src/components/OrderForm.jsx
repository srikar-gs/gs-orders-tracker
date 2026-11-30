import { useEffect, useId, useMemo, useRef, useState } from "react"
import { ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Segmented } from "@/components/ui/segmented"
import { Textarea } from "@/components/ui/textarea"
import { todayISO } from "@/lib/format"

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
    product_size: "",
    price: "",
    uv: false,
    order_type: "new",
    quantity: "1",
    eta: "",
    details: "",
    finished: false,
  }
}

function fromOrder(order) {
  return {
    order_date: order.order_date,
    customer_name: order.customer_name,
    product_name: order.product_name || "",
    product_size: order.product_size,
    price: String(order.price),
    uv: order.uv,
    order_type: order.order_type,
    quantity: String(order.quantity),
    eta: order.eta || "",
    details: order.details,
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
          className="pr-9"
          autoComplete="off"
          required
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Toggle customer list"
          onClick={() => setOpen((v) => !v)}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
        >
          <ChevronDown className="size-4" />
        </button>
      </div>

      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          className="absolute top-10 right-0 left-0 z-30 max-h-52 overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
        >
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
export default function OrderForm({ initial, customers = [], onSubmit, submitLabel = "Save order" }) {
  const uid = useId()
  const id = (name) => `${uid}-${name}`
  const editing = Boolean(initial)
  const [values, setValues] = useState(() => (initial ? fromOrder(initial) : blank()))
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const customerRef = useRef(null)

  const set = (key) => (valueOrEvent) =>
    setValues((v) => ({ ...v, [key]: valueOrEvent?.target ? valueOrEvent.target.value : valueOrEvent }))

  async function submit(e) {
    e.preventDefault()
    setError("")

    const customer = toTitleCase(values.customer_name)
    const quantity = Number.parseInt(values.quantity, 10)
    const price = values.price === "" ? 0 : Number(values.price)
    if (!customer) return setError("Enter the customer name.")
    if (!Number.isInteger(quantity) || quantity < 1) return setError("Quantity must be 1 or more.")
    if (!Number.isFinite(price) || price < 0) return setError("Enter a valid price.")

    const payload = {
      order_date: values.order_date,
      customer_name: customer,
      product_name: toTitleCase(values.product_name),
      product_size: values.product_size.trim(),
      price,
      uv: values.uv,
      order_type: values.order_type,
      quantity,
      eta: values.eta || null,
      details: values.details.trim(),
    }
    if (editing) payload.finished = values.finished

    setBusy(true)
    try {
      await onSubmit(payload)
      if (!editing) {
        setValues(blank())
        // Jump back to the first field for the next order (desktop only; on phones it would pop the keyboard).
        if (window.matchMedia("(pointer: fine)").matches) customerRef.current?.focus()
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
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
          <Input
            id={id("product")}
            value={values.product_name}
            onChange={set("product_name")}
            onBlur={() => setValues((v) => ({ ...v, product_name: toTitleCase(v.product_name) }))}
            placeholder="e.g. Visiting cards"
          />
        </Field>
        <Field label="Product size" htmlFor={id("size")}>
          <Input id={id("size")} value={values.product_size} onChange={set("product_size")} placeholder="e.g. 24 x 36 in" />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantity" htmlFor={id("qty")}>
          <Input id={id("qty")} inputMode="numeric" value={values.quantity} onChange={set("quantity")} />
        </Field>
        <Field label="Price (₹)" htmlFor={id("price")}>
          <Input id={id("price")} inputMode="decimal" value={values.price} onChange={set("price")} placeholder="0" />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="UV">
          <Segmented label="UV" value={values.uv} onChange={set("uv")} options={UV_OPTIONS} />
        </Field>
        <Field label="Type">
          <Segmented label="Order type" value={values.order_type} onChange={set("order_type")} options={TYPE_OPTIONS} className="text-[11px]" />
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
            <Label htmlFor={id("details")}>Adjustment details</Label>
            <p className="mt-1 text-xs text-amber-900/75">Describe what changed, such as a correction, replacement, or extra work.</p>
          </div>
          <Textarea
            id={id("details")}
            rows={3}
            value={values.details}
            onChange={set("details")}
            placeholder="e.g. Replace 20 cards with the corrected phone number"
          />
        </div>
      ) : (
        <Field label="Order notes" htmlFor={id("details")}>
          <Textarea id={id("details")} rows={2} value={values.details} onChange={set("details")} placeholder="Optional notes" />
        </Field>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? "Saving…" : submitLabel}
      </Button>
    </form>
  )
}
