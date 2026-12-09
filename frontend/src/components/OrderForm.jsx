import { useEffect, useId, useMemo, useRef, useState } from "react"
import { ChevronDown, Eye, FileText, ImagePlus, Plus, X } from "lucide-react"
import AttachmentViewer from "@/components/AttachmentViewer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Segmented } from "@/components/ui/segmented"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { todayISO } from "@/lib/format"
import { combineNotes, splitNotes } from "@/lib/notes"

const UNIFIED_ACTIVE = "bg-primary text-primary-foreground shadow-xs"
const UV_OPTIONS = [
  { value: false, label: "No UV", activeClassName: UNIFIED_ACTIVE },
  { value: true, label: "UV", activeClassName: UNIFIED_ACTIVE },
]
const TYPE_OPTIONS = [
  { value: "new", label: "New", activeClassName: UNIFIED_ACTIVE },
  { value: "adjustment", label: "Adjustment", activeClassName: UNIFIED_ACTIVE },
]
const UNIT_OPTIONS = [
  { value: "cm", label: "cm" },
  { value: "in", label: "in" },
]
const ALLOWED_FILE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
])
const MAX_FILE_BYTES = 15 * 1024 * 1024
const FILE_TYPES_BY_EXTENSION = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

function prepareFile(file) {
  const extension = file.name.split(".").pop().toLowerCase()
  const type = !file.type || file.type === "application/octet-stream" ? FILE_TYPES_BY_EXTENSION[extension] : file.type
  if (!ALLOWED_FILE_TYPES.has(type)) throw new Error(`${file.name}: choose an image, PDF, TXT, DOCX or XLSX file.`)
  if (!file.size || file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: files must be between 1 byte and 15 MB.`)
  return type === file.type ? file : new File([file], file.name, { type, lastModified: file.lastModified })
}

function toTitleCase(value) {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.slice(0, 1).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ")
}

function normalizeWhitespace(value) {
  return value.trim().replace(/\s+/g, " ")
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
    brand: "",
    product_name: "",
    order_code: "",
    width_cm: "",
    height_cm: "",
    product_unit: "cm",
    board_width: "",
    board_height: "",
    board_unit: "cm",
    uv: false,
    order_type: "new",
    adjustment_kind: "",
    priority: "medium",
    color: "",
    quantity: "1",
    eta: "",
    prices_address_logos: "",
    details: "",
    adjustment_details: "",
    delivery_date: "",
    gs_code: "",
  }
}

function fromOrder(order) {
  const { orderNotes, adjustmentNotes } = splitNotes(order.details)
  const legacyDimensions = /^\s*([\d.]+)\s*[×xX]\s*([\d.]+)(?:\s*(cm|in))?/i.exec(order.product_size || "")
  const detectedUnit = order.product_unit || legacyDimensions?.[3]?.toLowerCase() || "cm"
  return {
    order_date: order.order_date,
    customer_name: order.customer_name || "",
    brand: order.brand || "",
    product_name: order.product_name || "",
    order_code: order.order_code || "",
    width_cm: order.width_cm != null ? String(order.width_cm) : (legacyDimensions?.[1] ?? ""),
    height_cm: order.height_cm != null ? String(order.height_cm) : (legacyDimensions?.[2] ?? ""),
    product_unit: detectedUnit === "in" ? "in" : "cm",
    board_width: order.board_width != null ? String(order.board_width) : "",
    board_height: order.board_height != null ? String(order.board_height) : "",
    board_unit: order.board_unit === "in" ? "in" : "cm",
    uv: Boolean(order.uv),
    order_type: order.order_type || "new",
    adjustment_kind: order.adjustment_kind || "",
    priority: order.priority || "medium",
    color: order.color || "",
    quantity: String(order.quantity || 1),
    eta: order.eta || "",
    prices_address_logos: order.prices_address_logos || "",
    details: orderNotes,
    adjustment_details: adjustmentNotes,
    delivery_date: order.delivery_date || "",
    gs_code: order.gs_code || "",
  }
}

function Field({ label, htmlFor, className, labelClassName, children }) {
  return (
    <div className={cn("grid min-w-0 gap-1.5", className)}>
      <Label htmlFor={htmlFor} className={cn("font-semibold text-slate-800", labelClassName)}>
        {label}
      </Label>
      {children}
    </div>
  )
}

function formatDimension(value) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? String(numeric) : ""
}

function DimensionInput({ id, tag, label, value, onChange, unit = "cm", min = 0.01 }) {
  const increment = 0.1

  function adjust(direction) {
    const next = value === "" ? increment : Math.max(min, Number(value) + direction * increment)
    const rounded = Number(next.toFixed(10))
    if (rounded > 0) onChange(String(rounded))
  }

  return (
    <div className="flex h-8 min-w-0 flex-1 items-center overflow-hidden rounded-md border border-input bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
      <span
        aria-hidden="true"
        className="grid h-full w-6 shrink-0 place-items-center border-r bg-slate-100 text-[0.6875rem] font-bold text-slate-600"
      >
        {tag}
      </span>
      <input
        id={id}
        type="number"
        min={min}
        step="any"
        inputMode="decimal"
        aria-label={`${label} (${unit})`}
        value={value}
        onChange={onChange}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault()
            adjust(event.key === "ArrowUp" ? 1 : -1)
          }
        }}
        className="h-full w-full min-w-0 bg-transparent px-2 text-sm font-semibold text-slate-950 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
    </div>
  )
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
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-2.5 text-xs shadow-xs">
      <button
        type="button"
        disabled={!onPreview}
        onClick={() => onPreview(file)}
        aria-label={`Preview ${file.name}`}
        className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-primary disabled:cursor-default"
      >
        {isImage && url ? <img src={url} alt="" loading="lazy" className="size-14 object-cover" /> : <FileText className="size-6" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-foreground" title={file.name}>{file.name}</p>
        <p className="mt-0.5 text-muted-foreground">
          {file.type === "application/pdf" ? "PDF" : isImage ? "Image" : "File"} · {(file.size / 1024 / 1024).toFixed(1)} MB
        </p>
        {progress && <p className="mt-1 font-medium text-primary">{progress}</p>}
      </div>
      {onPreview && (
        <button type="button" aria-label={`Preview ${file.name}`} onClick={() => onPreview(file)} className="rounded p-1 text-primary hover:bg-primary/10">
          <Eye className="size-4" />
        </button>
      )}
      {onRemove && (
        <button type="button" aria-label={`Remove ${file.name}`} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={onRemove}>
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

function SuggestionCombobox({
  id,
  inputRef,
  value,
  onChange,
  onNormalize,
  options,
  listTitle,
  browseLabel,
  required = false,
  inputClassName,
  showSimilarHint = false,
}) {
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
    if (!q) return options
    return options.filter((c) => c.toLowerCase().includes(q))
  }, [value, options])

  const similar = useMemo(
    () => (showSimilarHint ? findSimilarCustomer(value, options) : null),
    [showSimilarHint, value, options],
  )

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
            setOpen(false)
            if (value.trim() && onNormalize) onChange(onNormalize(value))
          }}
          className={cn("pr-8 font-semibold text-slate-950", inputClassName)}
          autoComplete="off"
          required={required}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={browseLabel}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => setOpen((v) => !v)}
          className="absolute top-1/2 right-1.5 inline-flex -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ChevronDown className="size-4" />
        </button>
      </div>

      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          className="absolute top-10 right-0 left-0 z-30 max-h-52 overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
        >
          <li className="px-2.5 py-1 text-xs font-medium text-muted-foreground">{listTitle}</li>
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
          <span className="truncate">
            Similar: <strong>{similar}</strong>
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
export default function OrderForm({
  initial,
  customers = [],
  brands = [],
  onSubmit,
  onDirtyChange,
  formRef,
  submitLabel = "Save order",
}) {
  const uid = useId()
  const id = (name) => `${uid}-${name}`
  const editing = Boolean(initial)
  const initialSnapshot = useMemo(() => (initial ? JSON.stringify(fromOrder(initial)) : null), [initial])
  const [values, setValues] = useState(() => (initial ? fromOrder(initial) : blank()))
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(null)
  const [uploadFiles, setUploadFiles] = useState([])
  const [queued, setQueued] = useState([])
  const [images, setImages] = useState([])
  const [selectionError, setSelectionError] = useState("")
  const [previewIndex, setPreviewIndex] = useState(null)
  const [queueEditIndex, setQueueEditIndex] = useState(null)
  const draftBeforeQueueEdit = useRef(null)
  const customerRef = useRef(null)
  const imageInputRef = useRef(null)

  useEffect(() => {
    if (!editing) return
    const dirty = JSON.stringify(values) !== initialSnapshot || images.length > 0
    onDirtyChange?.(dirty)
  }, [editing, values, images, initialSnapshot, onDirtyChange])

  const set = (key) => (valueOrEvent) =>
    setValues((v) => ({ ...v, [key]: valueOrEvent?.target ? valueOrEvent.target.value : valueOrEvent }))

  function payloadFromValues() {
    const customer = toTitleCase(values.customer_name)
    const quantity = Number.parseInt(values.quantity, 10)
    if (!customer) throw new Error("Enter the customer name.")
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Quantity must be 1 or more.")

    const width = values.width_cm === "" ? null : Number(values.width_cm)
    const height = values.height_cm === "" ? null : Number(values.height_cm)
    if ((width === null) !== (height === null) || (width !== null && (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0))) {
      throw new Error("Enter both print width and height as positive numbers.")
    }
    const boardWidth = values.board_width || null
    const boardHeight = values.board_height || null
    if ((boardWidth === null) !== (boardHeight === null)) {
      throw new Error("Enter both board width and board height, or leave both blank.")
    }
    if (boardWidth !== null && !(Number(boardWidth) > 0 && Number(boardHeight) > 0)) {
      throw new Error("Board width and height must be greater than zero.")
    }
    const productUnit = width === null ? null : values.product_unit
    const payload = {
      order_date: values.order_date,
      customer_name: customer,
      brand: normalizeWhitespace(values.brand),
      product_name: toTitleCase(values.product_name),
      order_code: values.order_code.trim(),
      product_size:
        width === null
          ? editing && initial.width_cm == null
            ? initial.product_size
            : ""
          : `${formatDimension(width)} × ${formatDimension(height)} ${productUnit}`,
      width_cm: width,
      height_cm: height,
      product_unit: productUnit,
      board_width: boardWidth,
      board_height: boardHeight,
      board_unit: boardWidth === null ? null : values.board_unit,
      uv: values.uv,
      order_type: values.order_type,
      adjustment_kind: values.order_type === "adjustment" ? values.adjustment_kind : "",
      priority: values.priority,
      color: values.color,
      quantity,
      eta: values.eta || null,
      prices_address_logos: values.prices_address_logos.trim(),
      details: combineNotes(values.details, values.order_type === "adjustment" ? values.adjustment_details : ""),
    }
    if (editing && initial.width_cm == null && width === null) {
      delete payload.width_cm
      delete payload.height_cm
      delete payload.product_unit
    }
    if (editing && initial.status === "done") {
      payload.delivery_date = values.delivery_date || null
      payload.gs_code = values.gs_code.trim()
    }
    return payload
  }

  function resetDraft() {
    setValues(blank())
    setImages([])
    setSelectionError("")
    if (imageInputRef.current) imageInputRef.current.value = ""
    if (window.matchMedia("(pointer: fine)").matches) customerRef.current?.focus()
  }

  function loadQueuedDraft(index) {
    if (queueEditIndex === null) {
      draftBeforeQueueEdit.current = { values, images, selectionError }
    }
    const draft = queued[index]
    setValues(fromOrder(draft.payload))
    setImages(draft.images)
    setQueueEditIndex(index)
    setError("")
    setSelectionError("")
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  function finishQueueEdit() {
    const draft = draftBeforeQueueEdit.current
    draftBeforeQueueEdit.current = null
    setQueueEditIndex(null)
    if (draft) {
      setValues(draft.values)
      setImages(draft.images)
      setSelectionError(draft.selectionError)
      setError("")
    } else {
      resetDraft()
    }
  }

  function removeQueuedDraft(index) {
    setQueued((items) => items.filter((_, itemIndex) => itemIndex !== index))
    if (queueEditIndex === index) {
      finishQueueEdit()
    } else if (queueEditIndex !== null && index < queueEditIndex) {
      setQueueEditIndex(queueEditIndex - 1)
    }
  }

  function addAnother() {
    try {
      setError("")
      if (queued.length >= 50) throw new Error("Save the current queue before adding more than 50 orders.")
      const draft = { payload: payloadFromValues(), images }
      setQueued((items) => (queueEditIndex === null ? [...items, draft] : items.map((item, index) => (index === queueEditIndex ? draft : item))))
      setQueueEditIndex(null)
      resetDraft()
    } catch (err) {
      setError(err.message)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setError("")
    if (!editing && queueEditIndex === null && queued.length > 0 && draftIsBlank) {
      return saveQueuedOrders()
    }
    let current
    try {
      current = payloadFromValues()
    } catch (err) {
      setError(err.message)
      return
    }

    if (!editing && queueEditIndex !== null) {
      setQueued((items) => items.map((item, index) => (index === queueEditIndex ? { payload: current, images } : item)))
      finishQueueEdit()
      return
    }

    const entry = { payload: current, images }
    const entries = editing ? [entry] : [...queued, entry]
    if (entries.length > 50) {
      setError("Save the 50 queued orders first. This draft will stay in the form.")
      return
    }
    setBusy(true)
    setUploadProgress(null)
    setUploadFiles(entries.flatMap((item) => item.images))
    try {
      const result = await onSubmit(editing ? entry : entries, setUploadProgress)
      if (editing && result?.failures?.length) {
        setImages(result.failures.map(({ file }) => file))
        setError(`Order changes saved. Retry these files: ${result.failures.map(({ file, message }) => `${file.name}: ${message}`).join("; ")}`)
      } else if (editing) {
        onDirtyChange?.(false)
      } else {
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
    setUploadFiles(queued.flatMap((entry) => entry.images))
    try {
      await onSubmit(queued, setUploadProgress)
      setQueued([])
      if (draftIsBlank) resetDraft()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const draftIsBlank =
    !images.length &&
    Object.entries(blank()).every(([key, value]) => key === "board_unit" || key === "product_unit" || values[key] === value)

  function chooseFiles(event) {
    const next = []
    const errors = []
    for (const file of event.target.files || []) {
      try {
        next.push(prepareFile(file))
      } catch (err) {
        errors.push(err.message)
      }
    }
    event.target.value = ""
    setSelectionError(errors.join(" "))
    setImages((files) => [...files, ...next])
  }

  const previewAttachments = useMemo(() => images.map((file) => ({ file })), [images])

  return (
    <form ref={formRef} onSubmit={submit} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5">
      {queued.length > 0 && !editing && (
        <section aria-label="Queued orders" className="grid min-w-0 gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
          <div>
            <h3 className="text-sm font-semibold">{queued.length} {queued.length === 1 ? "order" : "orders"} queued</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {queueEditIndex === null ? "Add another order below or save the queue." : "Update this order or return to a new draft."}
            </p>
          </div>
          <ul className="grid max-h-56 min-w-0 gap-2 overflow-y-auto">
            {queued.map(({ payload, images }, index) => (
              <li key={index} className={cn("grid min-w-0 gap-1.5 rounded-lg border bg-card p-2.5", queueEditIndex === index && "border-sky-400")}>
                <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
                  <p className="font-semibold">{payload.customer_name}</p>
                  <p className="text-muted-foreground">
                    {[payload.brand, payload.product_name || "No product"].filter(Boolean).join(" · ")} · Qty {payload.quantity}
                    {images.length > 0 && ` · ${images.length} files`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" aria-label={"Edit queued order " + (index + 1)} disabled={busy || queueEditIndex === index} onClick={() => loadQueuedDraft(index)}>Edit</Button>
                  <Button size="sm" variant="ghost" aria-label={"Remove queued order " + (index + 1)} className="text-destructive" disabled={busy} onClick={() => removeQueuedDraft(index)}>Remove</Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {queueEditIndex === null ? (
              <Button size="sm" disabled={busy} onClick={saveQueuedOrders}>Save {queued.length} queued {queued.length === 1 ? "order" : "orders"}</Button>
            ) : (
              <Button size="sm" variant="outline" disabled={busy} onClick={finishQueueEdit}>Cancel editing</Button>
            )}
          </div>
        </section>
      )}

      {/* Row 1: Date | ETA */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" htmlFor={id("date")}>
          <Input id={id("date")} type="date" value={values.order_date} onChange={set("order_date")} className="font-semibold text-slate-950" required />
        </Field>
        <Field label="ETA" htmlFor={id("eta")}>
          <Input id={id("eta")} type="date" value={values.eta} onChange={set("eta")} className="font-medium text-slate-950" />
        </Field>
      </div>

      {/* Row 2: Customer name | Product code */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Customer name" htmlFor={id("customer")} labelClassName="font-bold text-slate-900">
          <SuggestionCombobox
            id={id("customer")}
            inputRef={customerRef}
            value={values.customer_name}
            onChange={set("customer_name")}
            onNormalize={toTitleCase}
            options={customers}
            listTitle="Saved customers"
            browseLabel="Browse saved customers"
            required
            showSimilarHint
            inputClassName="font-bold text-slate-950"
          />
        </Field>
        <Field label="Product code" htmlFor={id("code")}>
          <Input id={id("code")} value={values.order_code} onChange={set("order_code")} className="font-semibold text-slate-950" />
        </Field>
      </div>

      {/* Row 3: Brand | Product name */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Brand" htmlFor={id("brand")} labelClassName="font-bold text-slate-900">
          <SuggestionCombobox
            id={id("brand")}
            value={values.brand}
            onChange={set("brand")}
            onNormalize={normalizeWhitespace}
            options={brands}
            listTitle="Saved brands"
            browseLabel="Browse saved brands"
            inputClassName="font-bold text-slate-950"
          />
        </Field>
        <Field label="Product name" htmlFor={id("product")} labelClassName="font-bold text-slate-900">
          <Input
            id={id("product")}
            value={values.product_name}
            onChange={set("product_name")}
            onBlur={() => setValues((v) => ({ ...v, product_name: toTitleCase(v.product_name) }))}
            className="font-bold text-slate-950"
          />
        </Field>
      </div>

      {/* Compact Sizes block: Print row + Board row with individual cm/in toggles */}
      <section aria-label="Sizes" className="grid gap-2 rounded-lg border bg-muted/20 p-2.5">
        {editing && initial.width_cm == null && initial.product_size && (
          <p className="text-xs text-muted-foreground">
            Existing size: <strong>{initial.product_size}</strong>
          </p>
        )}
        <div className="flex items-center gap-1.5">
          <span className="w-10 shrink-0 text-xs font-semibold text-slate-700">Print</span>
          <DimensionInput id={id("width")} tag="W" label="print width" value={values.width_cm} onChange={set("width_cm")} unit={values.product_unit} />
          <span className="text-xs font-semibold text-muted-foreground" aria-hidden="true">×</span>
          <DimensionInput id={id("height")} tag="H" label="print height" value={values.height_cm} onChange={set("height_cm")} unit={values.product_unit} />
          <Segmented label="Print size unit" compact className="w-16 shrink-0" value={values.product_unit} onChange={set("product_unit")} options={UNIT_OPTIONS} />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-10 shrink-0 text-xs font-semibold text-slate-700">Board</span>
          <DimensionInput id={id("board-width")} tag="W" label="board width" value={values.board_width} onChange={set("board_width")} unit={values.board_unit} min={0} />
          <span className="text-xs font-semibold text-muted-foreground" aria-hidden="true">×</span>
          <DimensionInput id={id("board-height")} tag="H" label="board height" value={values.board_height} onChange={set("board_height")} unit={values.board_unit} min={0} />
          <Segmented label="Board size unit" compact className="w-16 shrink-0" value={values.board_unit} onChange={set("board_unit")} options={UNIT_OPTIONS} />
        </div>
      </section>

      {/* Quantity (numeric input) | Priority | Print colors */}
      <div className="grid grid-cols-3 gap-2.5">
        <Field label="Quantity" htmlFor={id("qty")} labelClassName="font-bold text-slate-900">
          <Input
            id={id("qty")}
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={values.quantity}
            onChange={set("quantity")}
            className="font-bold text-slate-950"
            required
          />
        </Field>
        <Field label="Priority" htmlFor={id("priority")}>
          <select id={id("priority")} value={values.priority} onChange={set("priority")} className="h-9 rounded-md border bg-card px-2.5 text-sm font-medium">
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </Field>
        <Field label="Print colors" htmlFor={id("color")}>
          <select id={id("color")} value={values.color} onChange={set("color")} className="h-9 rounded-md border bg-card px-2.5 text-sm font-medium">
            <option value="">Select</option>
            <option value="1 Col">1 Col</option>
            <option value="2 Col">2 Col</option>
            <option value="4 Col">4 Col</option>
          </select>
        </Field>
      </div>

      {/* Compact UV & Type toggles with unified active color */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="UV">
          <Segmented label="UV" compact value={values.uv} onChange={set("uv")} options={UV_OPTIONS} />
        </Field>
        <Field label="Type">
          <Segmented label="Order type" compact value={values.order_type} onChange={set("order_type")} options={TYPE_OPTIONS} />
        </Field>
      </div>

      {values.order_type === "adjustment" && (
        <div className="grid gap-2 rounded-lg border border-sky-200 bg-sky-50/60 p-3">
          <div>
            <Label htmlFor={id("adjustment-kind")}>Adjustment option</Label>
            <select id={id("adjustment-kind")} value={values.adjustment_kind} onChange={set("adjustment_kind")} className="mt-1.5 h-9 w-full rounded-md border bg-card px-3 text-sm">
              <option value="">Choose an option</option>
              <option value="reprint">Reprint</option>
              <option value="modification">Modification</option>
            </select>
            <Label className="mt-2.5" htmlFor={id("adjustment-details")}>Adjustment notes</Label>
          </div>
          <Textarea
            id={id("adjustment-details")}
            rows={2}
            value={values.adjustment_details}
            onChange={set("adjustment_details")}
          />
        </div>
      )}

      {editing && initial.status === "done" && (
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
          <Field label="Delivery date" htmlFor={id("delivery-date")}>
            <Input id={id("delivery-date")} type="date" value={values.delivery_date} onChange={set("delivery_date")} className="font-semibold text-slate-950" />
          </Field>
          <Field label="GS Code" htmlFor={id("gs-code")}>
            <Input id={id("gs-code")} value={values.gs_code} onChange={set("gs_code")} className="font-mono font-semibold text-slate-950" />
          </Field>
        </div>
      )}

      {/* New field directly above Order notes */}
      <Field label="Prices / Address / Logos" htmlFor={id("prices")} labelClassName="font-bold text-slate-900">
        <Textarea
          id={id("prices")}
          rows={2}
          value={values.prices_address_logos}
          onChange={set("prices_address_logos")}
          className="font-medium text-slate-950"
        />
      </Field>

      <Field label="Order notes" htmlFor={id("details")} labelClassName="font-bold text-slate-900">
        <Textarea
          id={id("details")}
          rows={3}
          value={values.details}
          onChange={set("details")}
          className="font-medium text-slate-950"
        />
      </Field>

      <Field label="Reference images & files">
        <input ref={imageInputRef} type="file" accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.docx,.xlsx" multiple hidden onChange={chooseFiles} />
        <button type="button" disabled={busy} onClick={() => imageInputRef.current?.click()} className="flex min-h-20 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-4 text-sm font-medium text-primary transition-colors hover:bg-primary/10">
          <ImagePlus className="size-5" /> Add reference images or files
        </button>
        <p className="text-xs text-muted-foreground">JPG, PNG, WebP, GIF, PDF, TXT, DOCX or XLSX. Up to 15 MB per file and 25 megapixels per image.</p>
        {selectionError && <p role="alert" className="text-sm text-destructive">{selectionError}</p>}
        {images.length > 0 && <p role="status" className="text-xs font-medium text-primary">{images.length} selected. Files upload when you save.</p>}
        {images.length > 0 && !busy && (
          <div className="grid gap-2">
            {images.map((image, index) => (
              <FilePreview
                key={`${image.name}-${image.lastModified}-${index}`}
                file={image}
                onPreview={() => setPreviewIndex(index)}
                onRemove={() => setImages((items) => items.filter((_, i) => i !== index))}
              />
            ))}
          </div>
        )}
      </Field>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!editing && queueEditIndex === null && (
        <Button type="button" size="lg" variant="outline" onClick={addAnother} disabled={busy}>
          <Plus /> Queue &amp; add another
        </Button>
      )}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? "Saving…" : queueEditIndex !== null ? "Update queued order" : queued.length ? (draftIsBlank ? `Save ${queued.length} queued orders` : `Save ${queued.length + 1} orders`) : submitLabel}
      </Button>
      {busy && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40 p-4" role="status" aria-live="assertive">
          <div className="w-full max-w-md rounded-2xl bg-card p-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="size-7 shrink-0 animate-spin rounded-full border-[0.1875rem] border-primary/20 border-t-primary" />
              <div>
                <p className="font-semibold">{uploadProgress ? `Uploading file ${uploadProgress.current} of ${uploadProgress.total}` : "Saving your order"}</p>
                <p className="text-sm text-muted-foreground">{uploadProgress ? "Each reference is processed separately." : "Creating the order record…"}</p>
              </div>
            </div>
            {uploadProgress && (
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${uploadProgress.percent}%` }} />
              </div>
            )}
            {uploadFiles.length > 0 && (
              <div className="mt-4 max-h-72 space-y-2 overflow-y-auto border-t pt-3">
                {uploadFiles.map((file, index) => (
                  <FilePreview
                    key={`${file.name}-${file.lastModified}-${index}`}
                    file={file}
                    progress={uploadProgress ? (index + 1 === uploadProgress.current ? `${uploadProgress.percent}% uploaded` : index + 1 < uploadProgress.current ? "Processed" : "Waiting") : "Waiting to upload"}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <AttachmentViewer
        attachments={previewIndex !== null ? previewAttachments : []}
        initialIndex={previewIndex ?? 0}
        onClose={() => setPreviewIndex(null)}
      />
    </form>
  )
}
