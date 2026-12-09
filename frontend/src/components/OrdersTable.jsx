import { Fragment, useState } from "react"
import { ChevronDown, ChevronRight, FileText, LoaderCircle, Trash2 } from "lucide-react"
import AttachmentViewer from "@/components/AttachmentViewer"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { etaState, formatBoardSize, formatDay, formatPrintSize, todayISO } from "@/lib/format"
import { notesSummary } from "@/lib/notes"

const STATUS_BADGE = {
  pending: { label: "Pending", className: "bg-sky-100 text-sky-800" },
  working: { label: "Working", className: "bg-indigo-100 text-indigo-900" },
  hold: { label: "Hold", className: "bg-amber-100 text-amber-900" },
  done: { label: "Done", className: "bg-emerald-100 text-emerald-800" },
}

function PeopleChips({ names = [], tone = "indigo" }) {
  if (!names?.length) return <span className="text-xs text-muted-foreground">—</span>
  const cls =
    tone === "emerald"
      ? "bg-emerald-100 text-emerald-900 border-emerald-200"
      : "bg-indigo-100 text-indigo-900 border-indigo-200"
  return (
    <div className="flex flex-wrap gap-1">
      {names.map((name) => (
        <span key={name} className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold", cls)}>
          {name}
        </span>
      ))}
    </div>
  )
}

function StatusCell({ order, today }) {
  const statusKey = order.status || (order.finished ? "done" : "pending")
  const badge = STATUS_BADGE[statusKey] || STATUS_BADGE.pending
  const priorityCls =
    order.priority === "high"
      ? "bg-rose-100 text-rose-800"
      : order.priority === "low"
        ? "bg-emerald-100 text-emerald-800"
        : "bg-amber-100 text-amber-800"
  const eta = etaState(order, today)
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap gap-1">
        <span className={cn("rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold capitalize", priorityCls)}>
          {order.priority}
        </span>
        <span className={cn("rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold", badge.className)}>
          {badge.label}
        </span>
      </div>
      {eta !== "none" && statusKey !== "done" && (
        <span
          className={cn(
            "text-xs font-semibold",
            eta === "overdue" ? "text-rose-700" : eta === "today" ? "text-amber-700" : "text-slate-600",
          )}
        >
          {eta === "today" ? "ETA: Today" : eta === "overdue" ? `${formatDay(order.eta)} · Overdue` : `ETA: ${formatDay(order.eta)}`}
        </span>
      )}
    </div>
  )
}

function SpecificationsCell({ order, showNotes = false }) {
  const printSize = formatPrintSize(order)
  const boardSize = formatBoardSize(order)
  const notes = showNotes ? notesSummary(order.details) : ""
  return (
    <div className="grid gap-1 text-xs">
      {order.prices_address_logos && (
        <p className="whitespace-pre-wrap break-words font-medium text-slate-800">{order.prices_address_logos}</p>
      )}
      <p className="font-semibold text-slate-900">{printSize || "—"}</p>
      <p className="font-medium text-slate-700">
        Qty {order.quantity}
        {order.color && ` · ${order.color}`}
        {order.uv && " · UV"}
        {order.order_type === "adjustment" && " · Adjustment"}
      </p>
      {boardSize !== "-" && <p className="text-muted-foreground [overflow-wrap:anywhere]">Board: {boardSize}</p>}
      {notes && (
        <p className="mt-1 whitespace-pre-wrap break-words text-slate-700">
          <span className="font-semibold text-slate-600">Notes: </span>
          {notes}
        </p>
      )}
    </div>
  )
}

function References({ attachments = [], onOpenGallery }) {
  if (!attachments.length) return <span className="text-xs text-muted-foreground">—</span>
  const first = attachments[0]
  const extra = attachments.length - 1
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        title={`Preview ${first.original_name}`}
        aria-label={`Preview ${first.original_name}`}
        onClick={(event) => {
          event.stopPropagation()
          onOpenGallery(attachments, 0)
        }}
        className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg border bg-slate-100 text-primary hover:ring-2 hover:ring-ring"
      >
        {first.is_image ? (
          <img src={first.thumbnail_url} alt="" loading="lazy" decoding="async" className="size-9 object-cover" />
        ) : (
          <FileText className="size-4" />
        )}
      </button>
      {extra > 0 && (
        <button
          type="button"
          title={`View all ${attachments.length} reference files`}
          aria-label={`View ${extra} more reference files`}
          onClick={(event) => {
            event.stopPropagation()
            onOpenGallery(attachments, 0)
          }}
          className="inline-flex h-8 min-w-7 items-center justify-center rounded-md border border-sky-300 bg-sky-50 px-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
        >
          +{extra}
        </button>
      )}
    </div>
  )
}

function Actions({ order, onStatusSelect, onDelete, inline = false }) {
  const statusValue = order.status || (order.finished ? "done" : "pending")
  return (
    <div
      className={cn(
        "flex items-end justify-end gap-1.5",
        inline ? "flex-row items-center" : "flex-col 2xl:flex-row 2xl:items-center",
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <select
        aria-label={`Change status for ${order.customer_name}`}
        disabled={order.updating}
        value={statusValue}
        onChange={(e) => onStatusSelect(order, e.target.value)}
        className="h-8 max-w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 shadow-xs disabled:opacity-50"
      >
        <option value="pending">Pending</option>
        <option value="working">Working</option>
        <option value="hold">Hold</option>
        <option value="done">Done</option>
      </select>
      <Button
        size="icon"
        variant="outline"
        className="size-8 shrink-0 border-slate-200 bg-white text-slate-600 shadow-xs hover:border-red-200 hover:bg-red-50 hover:text-destructive"
        aria-label={`Delete order for ${order.customer_name}`}
        onClick={() => onDelete(order)}
      >
        {order.updating ? <LoaderCircle className="animate-spin" /> : <Trash2 />}
      </Button>
    </div>
  )
}

function rowProps(onPreview, order) {
  return {
    onClick: (event) => {
      if (!event.target.closest("button, a, input, select, label, [data-slot^='dialog']")) {
        onPreview(order)
      }
    },
  }
}

function OrderHeaderCell({ serial, order, onPreview }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center justify-center rounded-md bg-sky-600 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
          {serial}
        </span>
        <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-0.5 text-sm font-semibold text-slate-800">
          {formatDay(order.order_date)}
        </span>
      </div>
      <button
        type="button"
        onClick={() => onPreview(order)}
        className="mt-1.5 block max-w-full truncate rounded-sm text-left text-base font-bold text-slate-950 hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        title={order.customer_name}
      >
        {order.customer_name}
      </button>
      <p className="mt-0.5 break-words text-sm font-semibold text-slate-800">
        {[order.brand, order.product_name || "Product not specified"].filter(Boolean).join(" · ")}
        {order.order_code && (
          <span className="ml-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-700">
            {order.order_code}
          </span>
        )}
      </p>
    </div>
  )
}

function TableSkeleton() {
  return (
    <div className="divide-y p-4" role="status" aria-label="Loading orders">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-sky-800">
        <LoaderCircle className="size-4 animate-spin text-primary" />
        Loading your worklist…
      </div>
      {Array.from({ length: 5 }).map((_, idx) => (
        <div key={idx} className="grid gap-3 py-3 sm:grid-cols-[1.6fr_1.3fr_0.9fr_0.7fr_1.2fr] sm:items-center">
          <div className="grid gap-2">
            <div className="flex gap-2">
              <div className="gs-skeleton h-5 w-8 rounded" />
              <div className="gs-skeleton h-5 w-28 rounded" />
            </div>
            <div className="gs-skeleton h-5 w-44 rounded" />
            <div className="gs-skeleton h-4 w-36 rounded" />
          </div>
          <div className="grid gap-2">
            <div className="gs-skeleton h-4 w-36 rounded" />
            <div className="gs-skeleton h-4 w-24 rounded" />
          </div>
          <div className="gs-skeleton h-6 w-24 rounded-full" />
          <div className="gs-skeleton h-9 w-9 rounded-lg" />
          <div className="gs-skeleton h-8 w-full rounded" />
        </div>
      ))}
    </div>
  )
}

function monthLabel(date) {
  const [year, month] = date.split("-").map(Number)
  return new Date(year, month - 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
}

export default function OrdersTable({
  orders,
  filter,
  groupByMonth,
  searching,
  loading,
  fetching = false,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onStatusSelect,
  onPreview,
  onDelete,
  page = 1,
  pageSize = 10,
}) {
  const today = todayISO()
  const [collapsedMonths, setCollapsedMonths] = useState({})
  const [gallery, setGallery] = useState({ items: [], index: 0 })

  const isWorkingTab = filter === "working"
  const isHoldTab = filter === "hold"
  const isDoneTab = filter === "finished" || filter === "done"

  if (loading) return <TableSkeleton />

  if (!orders.length) {
    return (
      <div className="relative">
        {fetching && (
          <div className="h-1 w-full overflow-hidden bg-sky-100">
            <div className="gs-progress-bar h-full w-1/3 rounded-full bg-primary" />
          </div>
        )}
        <p className="px-4 py-12 text-center text-sm text-muted-foreground">
          {searching ? "No orders match your search or filters." : isDoneTab ? "Nothing finished yet." : "No orders here. Add one with the form."}
        </p>
      </div>
    )
  }

  const allSelected = orders.length > 0 && orders.every((o) => selectedIds?.has(o.id))
  const groups = new Map()
  orders.forEach((order, index) => {
    const label = groupByMonth ? monthLabel(order.order_date) : ""
    if (!groups.has(label)) groups.set(label, { label, items: [] })
    groups.get(label).items.push({ order, index })
  })

  // Dynamic column count for group header colspan
  let colCount = 7 // checkbox + order + spec + priority/status + files + notes + actions
  if (isWorkingTab) colCount = 8 // checkbox + order + spec + assigned_to + working_notes + files + notes + actions (or combined)
  if (isHoldTab) colCount = 8
  if (isDoneTab) colCount = 9

  return (
    <div className="relative">
      {fetching && (
        <div className="pointer-events-none sticky top-0 z-20">
          <div className="h-1 w-full overflow-hidden bg-sky-100">
            <div className="gs-progress-bar h-full w-1/3 rounded-full bg-primary" />
          </div>
          <div className="flex justify-end px-4 pt-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/95 px-3 py-1 text-xs font-semibold text-sky-900 shadow-sm">
              <LoaderCircle className="size-3.5 animate-spin text-primary" />
              Updating worklist…
            </span>
          </div>
        </div>
      )}

      {/* Mobile Cards */}
      <ul className={cn("divide-y xl:hidden transition-opacity", fetching && "opacity-60")}>
        {orders.map((order, index) => {
          const serial = (page - 1) * pageSize + index + 1
          const notes = notesSummary(order.details)
          const checked = Boolean(selectedIds?.has(order.id))
          return (
            <li
              key={order.id}
              {...rowProps(onPreview, order)}
              className={cn(
                "grid cursor-pointer gap-3 p-4 transition-colors hover:bg-primary/5",
                index % 2 && "bg-sky-100/65",
                checked && "bg-sky-100/80 ring-1 ring-inset ring-sky-300",
              )}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={checked}
                  aria-label={`Select order ${serial}`}
                  onChange={() => onToggleSelect(order.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                <div className="min-w-0 flex-1">
                  <OrderHeaderCell serial={serial} order={order} onPreview={onPreview} />
                </div>
              </div>

              <div className="grid gap-1.5 pl-7">
                <StatusCell order={order} today={today} />
                <SpecificationsCell order={order} />

                {isWorkingTab && (
                  <div className="grid gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-indigo-900">Assigned to:</span>
                      <div className="mt-1">
                        <PeopleChips names={order.assigned_to} tone="indigo" />
                      </div>
                    </div>
                    {order.working_notes && (
                      <p className="whitespace-pre-wrap break-words text-slate-800">
                        <span className="font-semibold text-indigo-900">Working notes: </span>
                        {order.working_notes}
                      </p>
                    )}
                  </div>
                )}

                {isHoldTab && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-2.5 text-xs">
                    <span className="font-semibold text-amber-900">Hold reason: </span>
                    <span className="whitespace-pre-wrap break-words text-slate-800">{order.hold_reason || "—"}</span>
                  </div>
                )}

                {isDoneTab && (
                  <div className="grid gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 text-xs">
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        <strong className="text-emerald-900">Delivery date:</strong>{" "}
                        {order.delivery_date ? formatDay(order.delivery_date) : "—"}
                      </span>
                      {order.gs_code && (
                        <span>
                          <strong className="text-emerald-900">GS Code:</strong>{" "}
                          <span className="rounded border border-emerald-300 bg-white px-1.5 py-0.5 font-mono font-bold text-emerald-900">
                            {order.gs_code}
                          </span>
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-900">Delivered by:</span>
                      <div className="mt-1">
                        <PeopleChips names={order.delivered_by} tone="emerald" />
                      </div>
                    </div>
                    {order.delivery_notes && (
                      <p className="whitespace-pre-wrap break-words text-slate-800">
                        <span className="font-semibold text-emerald-900">Delivery notes: </span>
                        {order.delivery_notes}
                      </p>
                    )}
                  </div>
                )}

                {notes && (
                  <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
                    <span className="font-semibold text-slate-600">Notes: </span>
                    {notes}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <References
                    attachments={order.attachments}
                    onOpenGallery={(items, idx) => setGallery({ items, index: idx })}
                  />
                  <Actions order={order} onStatusSelect={onStatusSelect} onDelete={onDelete} inline />
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      {/* Desktop Table */}
      <div className={cn("hidden xl:block transition-opacity", fetching && "opacity-60")}>
        <Table className="table-fixed">
          <TableHeader>
            <TableRow className="bg-slate-50/80">
              <TableHead className="w-[2.5rem] text-center">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  aria-label="Select all orders on this page"
                  className="size-4 accent-primary"
                />
              </TableHead>
              <TableHead className={isDoneTab ? "w-[16%]" : isWorkingTab || isHoldTab ? "w-[18%]" : "w-[21%]"}>Order</TableHead>
              <TableHead className={isDoneTab ? "w-[15%]" : isWorkingTab || isHoldTab ? "w-[16%]" : "w-[20%]"}>Specification</TableHead>
              {isWorkingTab && <TableHead className="w-[12%]">Assigned to</TableHead>}
              {isWorkingTab && <TableHead className="w-[13%]">Working notes</TableHead>}
              {isHoldTab && <TableHead className="w-[16%]">Hold status</TableHead>}
              {isDoneTab && <TableHead className="w-[11%]">Delivery date</TableHead>}
              {isDoneTab && <TableHead className="w-[10%]">Delivered by</TableHead>}
              {isDoneTab && <TableHead className="w-[8%]">GS Code</TableHead>}
              {isDoneTab && <TableHead>Delivery notes</TableHead>}
              {!isWorkingTab && !isDoneTab && <TableHead className={isHoldTab ? "w-[10%]" : "w-[11%]"}>Priority / Status</TableHead>}
              <TableHead className="w-[5.5rem]">Ref. files</TableHead>
              {!isDoneTab && <TableHead>Notes</TableHead>}
              <TableHead className="w-[8.25rem] text-right 2xl:w-[10.5rem]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...groups.values()].map((group) => (
              <Fragment key={group.label}>
                {group.label && (
                  <TableRow>
                    <TableCell colSpan={colCount} className="bg-primary/5 p-0">
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold tracking-wide text-primary uppercase hover:bg-primary/10"
                        aria-expanded={!collapsedMonths[group.label]}
                        onClick={() => setCollapsedMonths((value) => ({ ...value, [group.label]: !value[group.label] }))}
                      >
                        {collapsedMonths[group.label] ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
                        {group.label}
                        <span className="text-muted-foreground">({group.items.length})</span>
                      </button>
                    </TableCell>
                  </TableRow>
                )}
                {!collapsedMonths[group.label] &&
                  group.items.map(({ order, index }) => {
                    const serial = (page - 1) * pageSize + index + 1
                    const notes = notesSummary(order.details)
                    const checked = Boolean(selectedIds?.has(order.id))
                    return (
                      <TableRow
                        key={order.id}
                        {...rowProps(onPreview, order)}
                        className={cn(
                          "cursor-pointer align-top hover:bg-primary/5",
                          index % 2 && "bg-sky-100/65",
                          checked && "bg-sky-100/90",
                        )}
                      >
                        <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={`Select order ${serial}`}
                            onChange={() => onToggleSelect(order.id)}
                            className="mt-1 size-4 accent-primary"
                          />
                        </TableCell>
                        <TableCell className="min-w-0">
                          <OrderHeaderCell serial={serial} order={order} onPreview={onPreview} />
                        </TableCell>
                        <TableCell className="min-w-0">
                          <SpecificationsCell order={order} showNotes={isDoneTab} />
                        </TableCell>

                        {isWorkingTab && (
                          <TableCell>
                            <PeopleChips names={order.assigned_to} tone="indigo" />
                            <div className="mt-2">
                              <StatusCell order={order} today={today} />
                            </div>
                          </TableCell>
                        )}
                        {isWorkingTab && (
                          <TableCell className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
                            {order.working_notes || "—"}
                          </TableCell>
                        )}

                        {isHoldTab && (
                          <TableCell className="whitespace-pre-wrap break-words text-xs leading-relaxed font-medium text-amber-950">
                            {order.hold_reason || "—"}
                          </TableCell>
                        )}

                        {isDoneTab && (
                          <>
                            <TableCell className="text-xs font-semibold text-emerald-900">
                              {order.delivery_date ? formatDay(order.delivery_date) : "—"}
                            </TableCell>
                            <TableCell>
                              <PeopleChips names={order.delivered_by} tone="emerald" />
                            </TableCell>
                            <TableCell className="text-xs">
                              {order.gs_code ? (
                                <span className="inline-block rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono font-bold text-emerald-900">
                                  {order.gs_code}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
                              {order.delivery_notes || "—"}
                            </TableCell>
                          </>
                        )}

                        {!isWorkingTab && !isDoneTab && (
                          <TableCell>
                            <StatusCell order={order} today={today} />
                          </TableCell>
                        )}

                        <TableCell>
                          <References
                            attachments={order.attachments}
                            onOpenGallery={(items, idx) => setGallery({ items, index: idx })}
                          />
                        </TableCell>

                        {!isDoneTab && (
                          <TableCell className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
                            {notes || "—"}
                          </TableCell>
                        )}

                        <TableCell>
                          <Actions order={order} onStatusSelect={onStatusSelect} onDelete={onDelete} />
                        </TableCell>
                      </TableRow>
                    )
                  })}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>

      <AttachmentViewer
        attachments={gallery.items}
        initialIndex={gallery.index}
        onClose={() => setGallery({ items: [], index: 0 })}
      />
    </div>
  )
}
