import { useEffect, useId, useMemo, useRef, useState } from "react"
import { ChevronDown, ChevronUp, Eye, FileText, ImagePlus, Plus, X } from "lucide-react"
import AttachmentViewer from "@/components/AttachmentViewer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Segmented } from "@/components/ui/segmented"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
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
const BOARD_UNITS = [{ value: "cm", label: "cm" }, { value: "in", label: "in" }]
const ALLOWED_FILE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf", "text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"])
const MAX_FILE_BYTES = 15 * 1024 * 1024
const FILE_TYPES_BY_EXTENSION = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  pdf: "application/pdf", txt: "text/plain",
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
    board_width: "",
    board_height: "",
    board_unit: "cm",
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
    board_width: order.board_width ?? "",
    board_height: order.board_height ?? "",
    board_unit: order.board_unit ?? "cm",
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
    <div className={`grid min-w-0 gap-2 ${className || ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}

function formatDimension(value) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? String(numeric) : ""
}

function DimensionInput({ id, label, value, onChange, placeholder, unit = "cm", min = 0.01 }) {
  const increment = 0.1

  function adjust(direction) {
    const next = value === "" ? increment : Math.max(min, Number(value) + direction * increment)
    const rounded = Number(next.toFixed(10))
    if (rounded > 0) onChange(String(rounded))
  }

  return (
    <div className="relative">
      <Input id={id} type="number" min={min} step="any" inputMode="decimal" value={value}
        onChange={onChange} placeholder={placeholder}
        className="pr-8 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault()
            adjust(event.key === "ArrowUp" ? 1 : -1)
          }
        }}
      />
      <div className="absolute inset-y-0 right-0.5 grid w-7 grid-rows-2 text-muted-foreground">
        <button type="button" tabIndex={-1} aria-label={`Increase ${label} by ${increment} ${unit}`} onClick={() => adjust(1)} className="grid place-items-center rounded hover:bg-sky-100"><ChevronUp className="size-3" /></button>
        <button type="button" tabIndex={-1} aria-label={`Decrease ${label} by ${increment} ${unit}`} onClick={() => adjust(-1)} className="grid place-items-center rounded hover:bg-sky-100"><ChevronDown className="size-3" /></button>
      </div>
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
            setOpen(false)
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
          onPointerDown={(event) => event.preventDefault()}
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
  const [uploadFiles, setUploadFiles] = useState([])
  const [queued, setQueued] = useState([])
  const [images, setImages] = useState([])
  const [selectionError, setSelectionError] = useState("")
  const [previewFile, setPreviewFile] = useState(null)
  const [queueEditIndex, setQueueEditIndex] = useState(null)
  const draftBeforeQueueEdit = useRef(null)
  const customerRef = useRef(null)
  const imageInputRef = useRef(null)

  const set = (key) => (valueOrEvent) =>
    setValues((v) => ({ ...v, [key]: valueOrEvent?.target ? valueOrEvent.target.value : valueOrEvent }))

  function payloadFromValues() {
    const customer = toTitleCase(values.customer_name)
    const quantity = Number.parseInt(values.quantity === "other" ? values.custom_quantity : values.quantity, 10)
    if (!customer) throw new Error("Enter the customer name.")
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Quantity must be 1 or more.")

    const width = values.width_cm === "" ? null : Number(values.width_cm)
    const height = values.height_cm === "" ? null : Number(values.height_cm)
    if ((width === null) !== (height === null) || (width !== null && (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0))) {
      throw new Error("Enter both width and height as positive centimetre measurements.")
    }
    const boardWidth = values.board_width || null
    const boardHeight = values.board_height || null
    if ((boardWidth === null) !== (boardHeight === null)) {
      throw new Error("Enter both board width and board height, or leave both blank.")
    }
    if (boardWidth !== null && !(Number(boardWidth) > 0 && Number(boardHeight) > 0)) {
      throw new Error("Board width and height must be greater than zero.")
    }
    const payload = {
      order_date: values.order_date,
      customer_name: customer,
      product_name: toTitleCase(values.product_name),
      order_code: values.order_code.trim(),
      product_size: width === null ? (editing && initial.width_cm == null ? initial.product_size : "") : `${formatDimension(width)} × ${formatDimension(height)} CM`,
      width_cm: width,
      height_cm: height,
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
    setSelectionError("")
    if (imageInputRef.current) imageInputRef.current.value = ""
    if (window.matchMedia("(pointer: fine)").matches) customerRef.current?.focus()
  }

  function loadQueuedDraft(index) {
    if (queueEditIndex === null) {
      draftBeforeQueueEdit.current = { values, images, selectionError }
    }
    const draft = queued[index]
    setValues(fromOrder({ ...draft.payload, finished: false }))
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

    // Saving while a queued draft is open must update that draft, never create a duplicate order.
    if (!editing && queueEditIndex !== null) {
      setQueued((items) => items.map((item, index) => index === queueEditIndex ? { payload: current, images } : item))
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
      } else if (!editing) {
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

  const draftIsBlank = !images.length && Object.entries(blank()).every(([key, value]) => key === "board_unit" || values[key] === value)
  const boardUnitLabel = values.board_unit.toUpperCase()
  const boardInches = values.board_unit === "in"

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

  return (
    <form onSubmit={submit} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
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
                  <p className="font-medium">{payload.customer_name}</p>
                  <p className="text-muted-foreground">{payload.product_name || "No product"} ? Qty {payload.quantity}{images.length > 0 && (" ? " + images.length + " files")}</p>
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
          <DimensionInput id={id("width")} label="width" value={values.width_cm} onChange={set("width_cm")} placeholder="e.g. 60" />
        </Field>
        <Field label="Height (CM)" htmlFor={id("height")}>
          <DimensionInput id={id("height")} label="height" value={values.height_cm} onChange={set("height_cm")} placeholder="e.g. 90" />
        </Field>
        <section aria-labelledby={id("board-size")} className="col-span-2 grid min-w-0 grid-cols-2 gap-3 border-t pt-3">
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2">
            <h3 id={id("board-size")} className="text-sm font-semibold">Board size</h3>
            <Segmented label="Board size unit" className="w-24" value={values.board_unit} onChange={set("board_unit")} options={BOARD_UNITS} />
          </div>
          <Field label={<><span className="sr-only">Board </span>Width ({boardUnitLabel})</>} htmlFor={id("board-width")}>
            <DimensionInput id={id("board-width")} label="board width" value={values.board_width} onChange={set("board_width")}
              unit={values.board_unit} min={0} placeholder={boardInches ? "e.g. 24" : "e.g. 60"} />
          </Field>
          <Field label={<><span className="sr-only">Board </span>Height ({boardUnitLabel})</>} htmlFor={id("board-height")}>
            <DimensionInput id={id("board-height")} label="board height" value={values.board_height} onChange={set("board_height")}
              unit={values.board_unit} min={0} placeholder={boardInches ? "e.g. 36" : "e.g. 90"} />
          </Field>
        </section>
        <p className="col-span-2 text-xs text-muted-foreground">Print measurements are stored in centimetres. Board size is stored in the unit you pick. Leave blank when no dimensions apply.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 min-[380px]:grid-cols-3">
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

      <Field label="Reference images & files">
        <input ref={imageInputRef} type="file" accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.docx,.xlsx" multiple hidden onChange={chooseFiles} />
        <button type="button" disabled={busy} onClick={() => imageInputRef.current?.click()} className="flex min-h-24 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-4 text-sm font-medium text-primary transition-colors hover:bg-primary/10"><ImagePlus className="size-5" /> Add reference images or files</button>
        <p className="text-xs text-muted-foreground">JPG, PNG, WebP, GIF, PDF, TXT, DOCX or XLSX. Up to 15 MB per file and 25 megapixels per image.</p>
        {selectionError && <p role="alert" className="text-sm text-destructive">{selectionError}</p>}
        {images.length > 0 && <p role="status" className="text-xs font-medium text-primary">{images.length} selected. Files upload when you save.</p>}
        {images.length > 0 && !busy && <div className="grid gap-2">{images.map((image, index) => <FilePreview key={`${image.name}-${image.lastModified}-${index}`} file={image} onPreview={(file) => setPreviewFile({ file })} onRemove={() => setImages((items) => items.filter((_, i) => i !== index))} />)}</div>}
      </Field>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!editing && queueEditIndex === null && <Button type="button" size="lg" variant="outline" onClick={addAnother} disabled={busy}><Plus /> Queue &amp; add another</Button>}
      <Button type="submit" size="lg" disabled={busy}>{busy ? "Saving…" : queueEditIndex !== null ? "Update queued order" : queued.length ? draftIsBlank ? `Save ${queued.length} queued orders` : `Save ${queued.length + 1} orders` : submitLabel}</Button>
      {busy && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40 p-4" role="status" aria-live="assertive"><div className="w-full max-w-md rounded-2xl bg-card p-5 shadow-2xl"><div className="flex items-center gap-3"><div className="size-7 shrink-0 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" /><div><p className="font-semibold">{uploadProgress ? `Uploading file ${uploadProgress.current} of ${uploadProgress.total}` : "Saving your order"}</p><p className="text-sm text-muted-foreground">{uploadProgress ? "Each reference is processed separately." : "Creating the order record…"}</p></div></div>{uploadProgress && <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${uploadProgress.percent}%` }} /></div>}{uploadFiles.length > 0 && <div className="mt-4 max-h-72 space-y-2 overflow-y-auto border-t pt-3">{uploadFiles.map((file, index) => <FilePreview key={`${file.name}-${file.lastModified}-${index}`} file={file} progress={uploadProgress ? index + 1 === uploadProgress.current ? `${uploadProgress.percent}% uploaded` : index + 1 < uploadProgress.current ? "Processed" : "Waiting" : "Waiting to upload"} />)}</div>}</div></div>}
      <AttachmentViewer attachment={previewFile} onClose={() => setPreviewFile(null)} />
    </form>
  )
}
