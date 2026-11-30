import { Check, Pencil, RotateCcw, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { etaState, formatDay, formatMoney, todayISO } from "@/lib/format"

function Tags({ order }) {
  return (
    <div className="flex flex-wrap gap-1">
      {order.uv && <Badge variant="uv">UV</Badge>}
      {order.order_type === "adjustment" ? (
        <Badge variant="warning">Adjustment</Badge>
      ) : (
        <Badge variant="secondary">New</Badge>
      )}
      {order.finished && <Badge variant="success">Finished</Badge>}
    </div>
  )
}

function Eta({ order, today }) {
  const state = etaState(order, today)
  if (state === "none") return <span className="text-muted-foreground">—</span>
  return (
    <div className="whitespace-nowrap">
      <div className={cn(state === "overdue" && "font-medium text-red-600", state === "today" && "font-medium text-amber-600")}>
        {state === "today" ? "Today" : formatDay(order.eta)}
      </div>
      {state === "overdue" && <div className="text-xs text-red-600">Overdue</div>}
    </div>
  )
}

function Actions({ order, onToggle, onEdit, onDelete }) {
  return (
    <div className="flex items-center justify-end gap-1">
      <Button size="sm" variant={order.finished ? "ghost" : "outline"} onClick={() => onToggle(order)}>
        {order.finished ? <RotateCcw /> : <Check />}
        {order.finished ? "Reopen" : "Mark done"}
      </Button>
      <Button size="icon" variant="ghost" aria-label={`Edit order for ${order.customer_name}`} onClick={() => onEdit(order)}>
        <Pencil />
      </Button>
      <Button size="icon" variant="ghost" aria-label={`Delete order for ${order.customer_name}`} onClick={() => onDelete(order)}>
        <Trash2 />
      </Button>
    </div>
  )
}

function Empty({ filter, searching }) {
  const message = searching
    ? "No orders match your search."
    : filter === "finished"
      ? "Nothing finished yet."
      : "No orders here. Add one with the form."
  return <p className="px-4 py-12 text-center text-sm text-muted-foreground">{message}</p>
}

export default function OrdersTable({ orders, filter, searching, loading, onToggle, onEdit, onDelete }) {
  const today = todayISO()

  if (loading) return <p className="px-4 py-12 text-center text-sm text-muted-foreground">Loading orders…</p>
  if (orders.length === 0) return <Empty filter={filter} searching={searching} />

  return (
    <>
      {/* Phones: one card per order */}
      <ul className="divide-y md:hidden">
        {orders.map((order) => (
          <li key={order.id} className={cn("grid gap-2 p-4", order.finished && "opacity-60")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{order.customer_name}</p>
                <p className="text-sm text-muted-foreground">
                  {[order.product_name, order.product_size, `Qty ${order.quantity}`, formatMoney(order.price)].filter(Boolean).join(", ")}
                </p>
              </div>
              <div className="text-right text-sm">
                <p className="text-xs text-muted-foreground">ETA</p>
                <Eta order={order} today={today} />
              </div>
            </div>
            <Tags order={order} />
            {order.details && <p className="text-sm">{order.details}</p>}
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                {formatDay(order.order_date)}, by {order.created_by}
              </p>
              <Actions order={order} onToggle={onToggle} onEdit={onEdit} onDelete={onDelete} />
            </div>
          </li>
        ))}
      </ul>

      {/* Tablets and desktops: a real table */}
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Customer</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Size</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>ETA</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => (
              <TableRow key={order.id} className={cn(order.finished && "opacity-60")}>
                <TableCell className="max-w-64">
                  <p className="truncate font-medium">{order.customer_name}</p>
                  {order.details && <p className="line-clamp-1 text-xs text-muted-foreground">{order.details}</p>}
                </TableCell>
                <TableCell className="whitespace-nowrap">{order.product_name || "—"}</TableCell>
                <TableCell className="whitespace-nowrap">{order.product_size || "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{order.quantity}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{formatMoney(order.price)}</TableCell>
                <TableCell>
                  <Tags order={order} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{formatDay(order.order_date)}</TableCell>
                <TableCell>
                  <Eta order={order} today={today} />
                </TableCell>
                <TableCell>
                  <Actions order={order} onToggle={onToggle} onEdit={onEdit} onDelete={onDelete} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
