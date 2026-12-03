import { Fragment, useState } from "react"
import { Check, ChevronDown, ChevronRight, FileText, LoaderCircle, RotateCcw, Trash2 } from "lucide-react"
import AttachmentViewer from "@/components/AttachmentViewer"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { etaState, formatBoardSize, formatDay, todayISO } from "@/lib/format"
import { notesSummary } from "@/lib/notes"

function NotesPreview({ details }) {
  const [open, setOpen] = useState(false)
  const text = notesSummary(details)
  if (!text) return null
  return <div className="mt-1 min-w-0 text-xs text-muted-foreground">
    <span className="line-clamp-1 break-words">{text}</span>
    {text.length > 40 && <button type="button" className="mt-0.5 font-semibold text-primary hover:underline" onClick={(event) => { event.stopPropagation(); setOpen(true) }}>Show more</button>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="sm:max-w-xl"><DialogHeader><DialogTitle>Order notes</DialogTitle></DialogHeader><p className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap break-words text-sm leading-6">{text}</p></DialogContent></Dialog>
  </div>
}

function Status({ order }) {
  const priority = order.priority === "high" ? "bg-rose-100 text-rose-800" : order.priority === "low" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
  return <div className="flex flex-wrap gap-1"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize", priority)}>{order.priority}</span><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", order.finished ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700")}>{order.finished ? "Done" : "Pending"}</span></div>
}

function BoardSize({ order }) {
  return <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">Board: {formatBoardSize(order)}</p>
}

function Eta({ order, today }) {
  const state = etaState(order, today)
  if (state === "none") return <span className="text-muted-foreground">—</span>
  return <span className={cn("text-xs font-medium", state === "overdue" && "text-rose-700", state === "today" && "text-amber-700")}>{state === "today" ? "Today" : formatDay(order.eta)}{state === "overdue" && <span className="block text-[11px]">Overdue</span>}</span>
}

function References({ attachments = [], onPreview }) {
  if (!attachments.length) return <span className="text-xs text-muted-foreground">—</span>
  return <div className="flex flex-wrap items-center gap-1">{attachments.slice(0, 2).map((file) => <button type="button" key={file.id} title={`Preview ${file.original_name}`} aria-label={`Preview ${file.original_name}`} onClick={(event) => { event.stopPropagation(); onPreview(file) }} className="grid size-10 place-items-center overflow-hidden rounded-lg border bg-slate-100 text-primary hover:ring-2 hover:ring-ring">{file.is_image ? <img src={file.thumbnail_url} alt="" loading="lazy" decoding="async" className="size-10 object-cover" /> : <FileText className="size-4" />}</button>)}{attachments.length > 2 && <span className="text-xs font-medium text-muted-foreground">+{attachments.length - 2}</span>}</div>
}

function Actions({ order, onToggle, onDelete }) {
  const stop = (callback) => (event) => { event.stopPropagation(); callback(order) }
  return <div className="flex items-center justify-end gap-1"><Button size="sm" variant={order.finished ? "ghost" : "outline"} disabled={order.updating} onClick={stop(onToggle)}>{order.updating ? <LoaderCircle className="animate-spin" /> : order.finished ? <RotateCcw /> : <Check />}{order.updating ? "Updating" : order.finished ? "Reopen" : "Done"}</Button><Button size="icon" variant="ghost" aria-label={`Delete order for ${order.customer_name}`} onClick={stop(onDelete)}><Trash2 /></Button></div>
}

function rowProps(onPreview, order) {
  return { onClick: (event) => {
    if (!event.target.closest("button, a, [data-slot^='dialog']")) onPreview(order)
  } }
}

function OrderLink({ order, onPreview }) {
  return (
    <button type="button" onClick={() => onPreview(order)}
      className="mt-1 block max-w-full truncate rounded-sm text-left font-semibold hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      title={order.customer_name}>
      {order.customer_name}
    </button>
  )
}

function monthLabel(date) { const [year, month] = date.split("-").map(Number); return new Date(year, month - 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) }

export default function OrdersTable({ orders, filter, groupByMonth, searching, loading, onToggle, onPreview, onDelete, page = 1, pageSize = 10 }) {
  const today = todayISO()
  const [collapsedMonths, setCollapsedMonths] = useState({})
  const [previewFile, setPreviewFile] = useState(null)
  if (loading) return <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-4 py-12 text-sm text-muted-foreground" role="status"><span className="size-7 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />Loading your current orders…</div>
  if (!orders.length) return <p className="px-4 py-12 text-center text-sm text-muted-foreground">{searching ? "No orders match your search or filters." : filter === "finished" ? "Nothing finished yet." : "No orders here. Add one with the form."}</p>
  const groups = new Map()
  orders.forEach((order, index) => {
    const label = groupByMonth ? monthLabel(order.order_date) : ""
    if (!groups.has(label)) groups.set(label, { label, items: [] })
    groups.get(label).items.push({ order, index })
  })

  return <>
    <ul className="divide-y xl:hidden">{orders.map((order, index) => <li key={order.id} {...rowProps(onPreview, order)} className={cn("grid cursor-pointer gap-3 p-4 transition-colors hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none", index % 2 && "bg-sky-100/65")}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[11px] font-semibold tracking-wide text-primary uppercase">#{(page - 1) * pageSize + index + 1} · {formatDay(order.order_date)}</p><OrderLink order={order} onPreview={onPreview} /><p className="truncate text-sm text-muted-foreground">{order.product_name || "Product not specified"}{order.order_code && ` · ${order.order_code}`}</p></div><Eta order={order} today={today} /></div><div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Status order={order} /><span>{order.product_size || "No dimensions"}</span><span>Qty {order.quantity}</span></div><BoardSize order={order} /><NotesPreview details={order.details} /><div className="flex items-center justify-between gap-2"><References attachments={order.attachments} onPreview={setPreviewFile} /><Actions order={order} onToggle={onToggle} onDelete={onDelete} /></div></li>)}</ul>
    <div className="hidden xl:block"><Table className="table-fixed"><TableHeader><TableRow className="bg-slate-50/70"><TableHead className="w-[29%]">Order</TableHead><TableHead className="w-[15%]">Specifications</TableHead><TableHead className="w-[11%]">ETA</TableHead><TableHead className="w-[14%]">Priority / status</TableHead><TableHead className="w-[13%]">Files</TableHead><TableHead className="w-[18%] text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{[...groups.values()].map((group) => <Fragment key={group.label}>{group.label && <TableRow><TableCell colSpan={6} className="bg-primary/5 p-0"><button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold tracking-wide text-primary uppercase hover:bg-primary/10" aria-expanded={!collapsedMonths[group.label]} onClick={() => setCollapsedMonths((value) => ({ ...value, [group.label]: !value[group.label] }))}>{collapsedMonths[group.label] ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}{group.label}<span className="text-muted-foreground">({group.items.length})</span></button></TableCell></TableRow>}{!collapsedMonths[group.label] && group.items.map(({ order, index }) => <TableRow key={order.id} {...rowProps(onPreview, order)} className={cn("cursor-pointer hover:bg-primary/5", index % 2 && "bg-sky-100/65")}><TableCell className="min-w-0"><p className="text-[11px] font-medium text-muted-foreground">#{(page - 1) * pageSize + index + 1} · {formatDay(order.order_date)}</p><OrderLink order={order} onPreview={onPreview} /><p className="truncate text-xs text-muted-foreground" title={order.product_name}>{order.product_name || "Product not specified"}{order.order_code && ` · ${order.order_code}`}</p><NotesPreview details={order.details} /></TableCell><TableCell className="text-xs"><p className="break-words font-medium">{order.product_size || "—"}</p><p className="mt-1 text-muted-foreground">Qty {order.quantity}</p><BoardSize order={order} /></TableCell><TableCell><Eta order={order} today={today} /></TableCell><TableCell><Status order={order} /></TableCell><TableCell><References attachments={order.attachments} onPreview={setPreviewFile} /></TableCell><TableCell><Actions order={order} onToggle={onToggle} onDelete={onDelete} /></TableCell></TableRow>)}</Fragment>)}</TableBody></Table></div>
    <AttachmentViewer attachment={previewFile} onClose={() => setPreviewFile(null)} />
  </>
}
