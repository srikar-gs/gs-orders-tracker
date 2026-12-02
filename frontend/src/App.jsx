import { useCallback, useEffect, useRef, useState } from "react"
import { CircleHelp, Download, LogOut, MapPin, Phone, Search, SlidersHorizontal, Trash2 } from "lucide-react"
import LoginPage from "@/components/LoginPage"
import OrderForm from "@/components/OrderForm"
import OrdersTable from "@/components/OrdersTable"
import WalkthroughDialog from "@/components/WalkthroughDialog"
import TrashDialog from "@/components/TrashDialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import ConfirmDialog from "@/components/ConfirmDialog"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { api, clearSession, getToken, getUsername } from "@/lib/api"

const FILTERS = [
  { id: "pending", label: "Pending", count: (s) => s.open_orders },
  { id: "due_today", label: "Due today", count: (s) => s.due_today },
  { id: "overdue", label: "Overdue", count: (s) => s.overdue },
  { id: "finished", label: "Finished" },
  { id: "all", label: "All" },
]
const REFRESH_MS = 60_000 // refresh only visible dashboards to keep transfer usage low
const PAGE_SIZE = 10
const WALKTHROUGH_RETURN_MS = 1000 * 60 * 60 * 24 * 30

function walkthroughKey(username) {
  return `orders.walkthrough.seen.${encodeURIComponent(username)}`
}

function shouldShowWalkthrough(username) {
  const lastSeen = Number(localStorage.getItem(walkthroughKey(username)) || 0)
  return !lastSeen || Date.now() - lastSeen > WALKTHROUGH_RETURN_MS
}

function emptyTableFilters() {
  return {
    customer: "",
    product: "",
    product_size: "",
    order_type: "",
    quantity_min: "",
    quantity_max: "",
    order_date_from: "",
    order_date_to: "",
    eta_from: "",
    eta_to: "",
  }
}

function FilterField({ label, children }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  )
}

function useDebounced(value, ms = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return debounced
}

function Dashboard({ user, onLogout }) {
  const [filter, setFilter] = useState("pending")
  const [search, setSearch] = useState("")
  const q = useDebounced(search.trim())
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filters, setFilters] = useState(emptyTableFilters)
  const [filterDraft, setFilterDraft] = useState(emptyTableFilters)
  const [sortBy, setSortBy] = useState("default")
  const [sortDirection, setSortDirection] = useState("asc")
  const [walkthroughOpen, setWalkthroughOpen] = useState(() => shouldShowWalkthrough(user))
  const [page, setPage] = useState(1)
  const [orders, setOrders] = useState([])
  const [pageInfo, setPageInfo] = useState(null)
  const [stats, setStats] = useState(null)
  const [customers, setCustomers] = useState([])
  const [products, setProducts] = useState([])
  const [sizes, setSizes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [preflightError, setPreflightError] = useState("")
  const [editing, setEditing] = useState(null)
  const [orderToDelete, setOrderToDelete] = useState(null)
  const [trashOpen, setTrashOpen] = useState(false)
  const [trashItems, setTrashItems] = useState([])
  const [trashLoading, setTrashLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const latest = useRef(0)

  const load = useCallback(async () => {
    const id = ++latest.current // ignore answers that arrive after a newer request
    try {
      const [result, counts] = await Promise.all([
        api.ordersPage({ status: filter, q, page, pageSize: PAGE_SIZE, filters, sortBy, sortDirection }),
        api.stats(),
      ])
      if (id !== latest.current) return
      setOrders(result.items)
      setPageInfo(result)
      setStats(counts)
      setError("")
    } catch (err) {
      if (id === latest.current && err.status !== 401) setError(err.message)
    } finally {
      if (id === latest.current) setLoading(false)
    }
  }, [filter, filters, page, q, sortBy, sortDirection])

  useEffect(() => {
    setPage(1)
  }, [filter, filters, q, sortBy, sortDirection])

  useEffect(() => {
    const lastPage = Math.max(1, Math.ceil((pageInfo?.total || 0) / PAGE_SIZE))
    if (page > lastPage) setPage(lastPage)
  }, [page, pageInfo])

  useEffect(() => {
    let timer
    const stopPolling = () => {
      if (timer) window.clearInterval(timer)
      timer = undefined
    }
    const startPolling = () => {
      if (document.visibilityState !== "visible" || timer) return
      load()
      timer = window.setInterval(() => {
        if (document.visibilityState === "visible") load()
      }, REFRESH_MS)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") startPolling()
      else stopPolling()
    }
    startPolling()
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      stopPolling()
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [load])

  const loadSuggestions = useCallback(() => {
    Promise.all([api.customers(), api.products(), api.sizes()])
      .then(([customerValues, productValues, sizeValues]) => {
        setCustomers(customerValues)
        setProducts(productValues)
        setSizes(sizeValues)
      })
      .catch(() => {})
  }, [])
  useEffect(() => {
    loadSuggestions()
  }, [loadSuggestions])

  useEffect(() => {
    api.preflight().then(() => setPreflightError("")).catch((err) => setPreflightError(err.message))
  }, [])

  async function createOrder(entries) {
    const created = entries.length === 1 ? [await api.createOrder(entries[0].payload)] : await api.createOrdersBulk(entries.map((entry) => entry.payload))
    await Promise.all(created.flatMap((order, index) => entries[index].images.map((file) => api.uploadAttachment(order.id, file))))
    loadSuggestions()
    if (filter === "finished") setFilter("pending") // the new order would be invisible there
    else await load()
  }

  async function saveEdit(entry) {
    await api.updateOrder(editing.id, entry.payload)
    await Promise.all(entry.images.map((file) => api.uploadAttachment(editing.id, file)))
    setEditing(null)
    loadSuggestions()
    await load()
  }

  async function toggleFinished(order) {
    try {
      await api.updateOrder(order.id, { finished: !order.finished })
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function removeOrder() {
    if (!orderToDelete) return
    try {
      await api.deleteOrder(orderToDelete.id)
      setOrderToDelete(null)
      if (trashOpen) loadTrash()
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function exportExcel() {
    setExporting(true)
    try {
      await api.exportExcel({ status: filter, q })
    } catch (err) {
      setError(err.message)
    } finally {
      setExporting(false)
    }
  }

  async function loadTrash() {
    setTrashLoading(true)
    try {
      setTrashItems(await api.trash())
    } catch (err) {
      setError(err.message)
    } finally {
      setTrashLoading(false)
    }
  }

  function openTrash() {
    setTrashOpen(true)
    loadTrash()
  }

  async function restoreTrash(id) {
    await api.restoreTrash(id)
    await Promise.all([loadTrash(), load()])
    loadSuggestions()
  }

  async function permanentlyDeleteTrash(ids) {
    await Promise.all(ids.map((id) => api.deleteTrash(id)))
    await loadTrash()
  }

  async function clearTrash() {
    await api.clearTrash()
    await loadTrash()
  }

  function applyFilters(e) {
    e.preventDefault()
    setFilters({ ...filterDraft })
    setPage(1)
    setFiltersOpen(false)
  }

  function clearFilters() {
    const cleared = emptyTableFilters()
    setFilterDraft(cleared)
    setFilters(cleared)
    setPage(1)
  }

  function sortOrders(field) {
    setPage(1)
    if (sortBy === field) {
      setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"))
    } else {
      setSortBy(field)
      setSortDirection("asc")
    }
  }

  const activeFilterCount = Object.values(filters).filter(Boolean).length

  function signOut() {
    clearSession()
    onLogout()
  }

  function finishWalkthrough() {
    localStorage.setItem(walkthroughKey(user), String(Date.now()))
    setWalkthroughOpen(false)
  }

  return (
    <div className="min-h-dvh">
      <header className="border-b bg-gradient-to-r from-sky-50 via-card to-amber-50">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-lg leading-tight font-semibold">GS Orders</h1>
            <p className="text-xs text-muted-foreground">Signed in as {user}</p>
          </div>
          <div className="hidden min-w-0 flex-1 justify-center lg:flex">
            <div className="max-w-md text-center text-[11px] leading-relaxed text-muted-foreground"><p className="inline"><MapPin className="mr-1 inline size-3" />Srinivas Gadiraju, 43-105-06, C/O M.V. Ramarao, P&amp;T Colony, Ajith Singh Nagar, Vijayawada – 520015</p><p className="ml-3 inline whitespace-nowrap"><Phone className="mr-1 inline size-3" />+91 9849086887</p></div>
          </div>
          <div data-tour="top-actions" className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setWalkthroughOpen(true)} aria-label="Open walkthrough">
              <CircleHelp />
              <span className="hidden sm:inline">Guide</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={openTrash} aria-label="Open trash">
              <Trash2 />
            </Button>
            <Button variant="outline" size="sm" onClick={exportExcel} disabled={exporting} aria-label="Export to Excel">
              <Download />
              <span className="hidden sm:inline">{exporting ? "Exporting…" : "Export to Excel"}</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={signOut} aria-label="Switch profile">
              <LogOut />
              <span className="hidden sm:inline">Switch profile</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1440px] gap-6 p-4 lg:grid-cols-[24rem_1fr] lg:items-start">
        <Card data-tour="new-order" className="lg:sticky lg:top-4">
          <CardHeader>
            <CardTitle>New order</CardTitle>
          </CardHeader>
          <CardContent>
            <OrderForm customers={customers} products={products} sizes={sizes} onSubmit={createOrder} />
          </CardContent>
        </Card>

        <section data-tour="orders-list" className="min-w-0 rounded-xl border bg-card">
          <div data-tour="filters-and-search" className="grid gap-3 border-b p-3 sm:p-4">
            <div className="flex gap-1 overflow-x-auto">
              {FILTERS.map((f) => (
                <Button
                  key={f.id}
                  size="sm"
                  variant={filter === f.id ? "default" : "ghost"}
                  aria-pressed={filter === f.id}
                  onClick={() => {
                    setFilter(f.id)
                    setPage(1)
                  }}
                >
                  {f.label}
                  {f.count && stats && <span className="tabular-nums opacity-70">{f.count(stats)}</span>}
                </Button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                type="search"
                aria-label="Search orders"
                placeholder="Search customer, product, size, type or notes"
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">Select a column heading to sort the table.</p>
              <Button
                size="sm"
                variant={filtersOpen || activeFilterCount ? "secondary" : "outline"}
                onClick={() => setFiltersOpen((open) => !open)}
                aria-expanded={filtersOpen}
              >
                <SlidersHorizontal />
                Filters{activeFilterCount ? ` (${activeFilterCount})` : ""}
              </Button>
            </div>

            {filtersOpen && (
              <form onSubmit={applyFilters} className="grid gap-4 rounded-lg border bg-muted/30 p-3 sm:p-4">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <FilterField label="Customer">
                    <Input value={filterDraft.customer} onChange={(e) => setFilterDraft((v) => ({ ...v, customer: e.target.value }))} placeholder="Any customer" />
                  </FilterField>
                  <FilterField label="Product">
                    <Input value={filterDraft.product} onChange={(e) => setFilterDraft((v) => ({ ...v, product: e.target.value }))} placeholder="Any product" />
                  </FilterField>
                  <FilterField label="Size">
                    <Input value={filterDraft.product_size} onChange={(e) => setFilterDraft((v) => ({ ...v, product_size: e.target.value }))} placeholder="Any size" />
                  </FilterField>
                  <FilterField label="Type (exact)">
                    <select
                      value={filterDraft.order_type}
                      onChange={(e) => setFilterDraft((v) => ({ ...v, order_type: e.target.value }))}
                      className="h-9 w-full rounded-md border bg-card px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <option value="">All types</option>
                      <option value="new">New</option>
                      <option value="adjustment">Adjustment</option>
                    </select>
                  </FilterField>
                  <FilterField label="Quantity from">
                    <Input type="number" min="1" inputMode="numeric" value={filterDraft.quantity_min} onChange={(e) => setFilterDraft((v) => ({ ...v, quantity_min: e.target.value }))} />
                  </FilterField>
                  <FilterField label="Quantity to">
                    <Input type="number" min="1" inputMode="numeric" value={filterDraft.quantity_max} onChange={(e) => setFilterDraft((v) => ({ ...v, quantity_max: e.target.value }))} />
                  </FilterField>
                  <FilterField label="Order date from">
                    <Input type="date" value={filterDraft.order_date_from} onChange={(e) => setFilterDraft((v) => ({ ...v, order_date_from: e.target.value }))} />
                  </FilterField>
                  <FilterField label="Order date to">
                    <Input type="date" value={filterDraft.order_date_to} onChange={(e) => setFilterDraft((v) => ({ ...v, order_date_to: e.target.value }))} />
                  </FilterField>
                  <FilterField label="ETA from">
                    <Input type="date" value={filterDraft.eta_from} onChange={(e) => setFilterDraft((v) => ({ ...v, eta_from: e.target.value }))} />
                  </FilterField>
                  <FilterField label="ETA to">
                    <Input type="date" value={filterDraft.eta_to} onChange={(e) => setFilterDraft((v) => ({ ...v, eta_to: e.target.value }))} />
                  </FilterField>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={clearFilters}>Clear</Button>
                  <Button type="submit">Apply filters</Button>
                </div>
              </form>
            )}
          </div>

          {error && (
            <p role="alert" className="border-b bg-red-50 px-4 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          {preflightError && (
            <p role="alert" className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900">Service check: {preflightError}. Please try again shortly.</p>
          )}

          <OrdersTable
            orders={orders}
            filter={filter}
            searching={q !== ""}
            loading={loading}
            onToggle={toggleFinished}
            onEdit={setEditing}
            onDelete={setOrderToDelete}
            sortBy={sortBy}
            sortDirection={sortDirection}
            onSort={sortOrders}
            page={page}
            pageSize={PAGE_SIZE}
          />

          {pageInfo && pageInfo.total > PAGE_SIZE && (
            <nav aria-label="Order pages" className="flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, pageInfo.total)} of {pageInfo.total} orders
              </p>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>
                  Previous
                </Button>
                <span className="min-w-16 text-center text-sm text-muted-foreground">
                  Page {page} of {Math.ceil(pageInfo.total / PAGE_SIZE)}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= Math.ceil(pageInfo.total / PAGE_SIZE)}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </Button>
              </div>
            </nav>
          )}
        </section>
      </main>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit order</DialogTitle>
            <DialogDescription>Change anything, then save.</DialogDescription>
          </DialogHeader>
          {editing && (
            <OrderForm key={editing.id} initial={editing} customers={customers} products={products} sizes={sizes} onSubmit={saveEdit} submitLabel="Save changes" />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={orderToDelete !== null}
        onOpenChange={(open) => !open && setOrderToDelete(null)}
        title="Move order to Trash?"
        description={orderToDelete ? `${orderToDelete.customer_name}'s order will leave the dashboard but stay safely in Trash until you permanently delete it.` : ""}
        confirmLabel="Move to Trash"
        onConfirm={removeOrder}
      />
      <TrashDialog
        open={trashOpen}
        onOpenChange={setTrashOpen}
        items={trashItems}
        loading={trashLoading}
        onRestore={restoreTrash}
        onDeleteSelected={permanentlyDeleteTrash}
        onClearAll={clearTrash}
      />
      <WalkthroughDialog open={walkthroughOpen} onOpenChange={setWalkthroughOpen} onFinish={finishWalkthrough} />
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState(() => (getToken() ? getUsername() : null))

  useEffect(() => {
    const onLogout = () => setUser(null) // fired by the API client when the login expires
    window.addEventListener("auth:logout", onLogout)
    return () => window.removeEventListener("auth:logout", onLogout)
  }, [])

  return user ? <Dashboard key={user} user={user} onLogout={() => setUser(null)} /> : <LoginPage onLogin={setUser} />
}
