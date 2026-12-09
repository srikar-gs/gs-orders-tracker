import { useCallback, useEffect, useRef, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  BookUser,
  CircleHelp,
  ClipboardList,
  Download,
  LogOut,
  MapPin,
  MoreHorizontal,
  Phone,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react"
import ConfirmDialog from "@/components/ConfirmDialog"
import ContactsDirectory from "@/components/ContactsDirectory"
import ExportDialog, { emptyExportCriteria } from "@/components/ExportDialog"
import FilterCombobox from "@/components/FilterCombobox"
import LoginPage from "@/components/LoginPage"
import OrderDetailDialog from "@/components/OrderDetailDialog"
import OrderForm from "@/components/OrderForm"
import OrdersTable from "@/components/OrdersTable"
import { BulkConfirmDialog, StatusTransitionDialog } from "@/components/StatusActionDialogs"
import StorageDialog from "@/components/StorageDialog"
import TrashDialog from "@/components/TrashDialog"
import UsefulInfo from "@/components/UsefulInfo"
import WalkthroughDialog from "@/components/WalkthroughDialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { api, clearSession, getToken, getUsername } from "@/lib/api"
import { cn } from "@/lib/utils"

const PRIMARY_TABS = [
  { id: "pending", label: "Pending", count: (s) => s.pending_orders },
  { id: "working", label: "Working", count: (s) => s.working_orders },
  { id: "hold", label: "Hold", count: (s) => s.hold_orders },
  { id: "finished", label: "Done" },
  { id: "all", label: "All" },
]
const OVERFLOW_TABS = [
  { id: "due_today", label: "Due today", count: (s) => s.due_today },
  { id: "overdue", label: "Overdue", count: (s) => s.overdue },
]
const FILTER_STYLES = {
  pending: "bg-sky-600 text-white hover:bg-sky-700",
  working: "bg-indigo-600 text-white hover:bg-indigo-700",
  hold: "bg-amber-500 text-slate-950 hover:bg-amber-400",
  finished: "bg-emerald-600 text-white hover:bg-emerald-700",
  all: "bg-slate-800 text-white hover:bg-slate-900",
  due_today: "bg-amber-500 text-slate-950 hover:bg-amber-400",
  overdue: "bg-rose-600 text-white hover:bg-rose-700",
}
const FILTER_LABELS = {
  customer: "Customer",
  brand: "Brand",
  product: "Product",
  product_size: "Size",
  order_type: "Type",
  priority: "Priority",
  color: "Colors",
  quantity_min: "Qty from",
  quantity_max: "Qty to",
  order_date_from: "Ordered from",
  order_date_to: "Ordered to",
  eta_from: "ETA from",
  eta_to: "ETA to",
}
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
    customer_exact: false,
    brand: "",
    brand_exact: false,
    product: "",
    product_exact: false,
    product_size: "",
    order_type: "",
    priority: "",
    color: "",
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
  const [section, setSection] = useState("worklist") // "worklist" | "directory" | "useful"
  const [filter, setFilter] = useState("pending")
  const [overflowOpen, setOverflowOpen] = useState(false)
  const overflowRef = useRef(null)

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
  const [brands, setBrands] = useState([])
  const [products, setProducts] = useState([])
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState("")
  const [preflightError, setPreflightError] = useState("")
  const [editing, setEditing] = useState(null)
  const [orderToDelete, setOrderToDelete] = useState(null)

  // Selection & bulk / status workflows
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [statusModal, setStatusModal] = useState(null) // { targetStatus, order?, bulkIds? }
  const [statusBusy, setStatusBusy] = useState(false)
  const [bulkConfirm, setBulkConfirm] = useState(null) // { mode: "delete" | "status", ids, payload?, summaryText }
  const [bulkBusy, setBulkBusy] = useState(false)

  const [trashOpen, setTrashOpen] = useState(false)
  const [storageOpen, setStorageOpen] = useState(false)
  const [trashItems, setTrashItems] = useState([])
  const [trashPage, setTrashPage] = useState(1)
  const [trashPageCount, setTrashPageCount] = useState(1)
  const [trashLoading, setTrashLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportCriteria, setExportCriteria] = useState(emptyExportCriteria)
  const [notice, setNotice] = useState("")
  const latest = useRef(0)

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(""), notice.includes("could not upload") ? 10000 : 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    const onDown = (event) => {
      if (overflowRef.current && !overflowRef.current.contains(event.target)) {
        setOverflowOpen(false)
      }
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [])

  const load = useCallback(async () => {
    const id = ++latest.current
    setFetching(true)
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
      if (id === latest.current) {
        setLoading(false)
        setFetching(false)
      }
    }
  }, [filter, filters, page, q, sortBy, sortDirection])

  useEffect(() => {
    setPage(1)
  }, [filter, filters, q, sortBy, sortDirection])

  useEffect(() => {
    setSelectedIds(new Set())
  }, [filter, filters, page, q, sortBy, sortDirection])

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

  const loadSuggestions = useCallback(async () => {
    try {
      const [customerValues, brandValues, productValues, profileValues] = await Promise.all([
        api.customers(),
        api.brands(),
        api.products(),
        api.profiles(),
      ])
      setCustomers(customerValues)
      setBrands(brandValues)
      setProducts(productValues)
      setProfiles(profileValues)
      return profileValues
    } catch {
      return profiles
    }
  }, [])

  useEffect(() => {
    loadSuggestions()
  }, [loadSuggestions])

  const refreshProfiles = useCallback(async () => {
    try {
      const list = await api.profiles()
      setProfiles(list)
      return list
    } catch {
      return profiles
    }
  }, [profiles])

  useEffect(() => {
    api.preflight().then(() => setPreflightError("")).catch((err) => setPreflightError(err.message))
  }, [])

  async function createOrder(entries, onUploadProgress) {
    const created = entries.length === 1 ? [await api.createOrder(entries[0].payload)] : await api.createOrdersBulk(entries.map((entry) => entry.payload))
    const files = created.flatMap((order, index) => entries[index].images.map((file) => ({ order, file })))
    const failedUploads = []
    for (let index = 0; index < files.length; index++) {
      const { order, file } = files[index]
      onUploadProgress?.({ current: index + 1, total: files.length, name: file.name, percent: 0 })
      try {
        await api.uploadAttachment(order.id, file, (percent) => onUploadProgress?.({ current: index + 1, total: files.length, name: file.name, percent }))
      } catch (err) {
        failedUploads.push(`${file.name} (${err.message})`)
      }
    }
    loadSuggestions()
    if (filter === "finished" || filter === "working" || filter === "hold") setFilter("pending")
    else await load()
    setNotice(`${created.length} order${created.length === 1 ? "" : "s"} saved${failedUploads.length ? `; ${failedUploads.join(", ")} could not upload. Open the order to retry.` : " successfully."}`)
  }

  async function saveEdit(entry, onUploadProgress) {
    const orderId = editing.id
    let updated = await api.updateOrder(orderId, entry.payload)
    const failures = []
    for (let index = 0; index < entry.images.length; index++) {
      const file = entry.images[index]
      onUploadProgress?.({ current: index + 1, total: entry.images.length, name: file.name, percent: 0 })
      try {
        updated = await api.uploadAttachment(orderId, file, (percent) => onUploadProgress?.({ current: index + 1, total: entry.images.length, name: file.name, percent }))
      } catch (err) {
        failures.push({ file, message: err.message })
      }
    }
    setEditing(updated)
    setOrders((items) => items.map((item) => (item.id === orderId ? updated : item)))
    loadSuggestions()
    void load()
    if (!failures.length) setNotice("Order changes saved.")
    return { failures }
  }

  async function handleStatusSelect(order, nextStatus) {
    const currentStatus = order.status || (order.finished ? "done" : "pending")
    if (nextStatus === currentStatus) return
    if (nextStatus === "pending") {
      setOrders((items) => items.map((item) => (item.id === order.id ? { ...item, updating: true } : item)))
      try {
        const updated = await api.updateOrder(order.id, { status: "pending" })
        setOrders((items) => items.map((item) => (item.id === updated.id ? updated : item)))
        if (editing?.id === updated.id) setEditing(updated)
        setNotice("Order moved to Pending.")
        await load()
      } catch (err) {
        setOrders((items) => items.map((item) => (item.id === order.id ? order : item)))
        setError(err.message)
      }
      return
    }
    setStatusModal({ targetStatus: nextStatus, order })
  }

  async function confirmStatusModal(payload) {
    if (!statusModal) return
    if (statusModal.bulkIds?.length) {
      const count = statusModal.bulkIds.length
      const labels = { pending: "Pending", working: "Working", hold: "Hold", done: "Done" }
      const extra =
        payload.assigned_to?.length
          ? ` (Assigned: ${payload.assigned_to.join(", ")})`
          : payload.delivered_by?.length
            ? ` (Delivered by: ${payload.delivered_by.join(", ")})`
            : ""
      setBulkConfirm({
        mode: "status",
        ids: statusModal.bulkIds,
        payload,
        summaryText: `Mark ${count} selected orders as ${labels[payload.status]}${extra}`,
      })
      setStatusModal(null)
      return
    }

    const order = statusModal.order
    setStatusBusy(true)
    try {
      const updated = await api.updateOrder(order.id, payload)
      setOrders((items) => items.map((item) => (item.id === updated.id ? updated : item)))
      if (editing?.id === updated.id) setEditing(updated)
      setStatusModal(null)
      const label = payload.status === "working" ? "Working" : payload.status === "hold" ? "Hold" : "Done"
      setNotice(`Order marked as ${label}.`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setStatusBusy(false)
    }
  }

  function startBulkStatus(nextStatus) {
    const ids = [...selectedIds]
    if (!ids.length) return
    if (nextStatus === "pending") {
      setBulkConfirm({
        mode: "status",
        ids,
        payload: { status: "pending" },
        summaryText: `Mark ${ids.length} selected ${ids.length === 1 ? "order" : "orders"} as Pending`,
      })
      return
    }
    setStatusModal({ targetStatus: nextStatus, bulkIds: ids })
  }

  function startBulkDelete() {
    const ids = [...selectedIds]
    if (!ids.length) return
    setBulkConfirm({
      mode: "delete",
      ids,
      summaryText: `Move ${ids.length} selected ${ids.length === 1 ? "order" : "orders"} to Trash? They can be restored from Trash later.`,
    })
  }

  async function executeBulkConfirm() {
    if (!bulkConfirm) return
    setBulkBusy(true)
    setError("")
    try {
      if (bulkConfirm.mode === "delete") {
        const res = await api.bulkDelete(bulkConfirm.ids)
        setNotice(`${res.deleted} ${res.deleted === 1 ? "order" : "orders"} moved to Trash.`)
      } else {
        const updated = await api.bulkStatus({ ids: bulkConfirm.ids, ...bulkConfirm.payload })
        setNotice(`Updated ${updated.length} ${updated.length === 1 ? "order" : "orders"}.`)
      }
      setSelectedIds(new Set())
      setBulkConfirm(null)
      if (trashOpen) await loadTrash()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBulkBusy(false)
    }
  }

  async function removeOrder() {
    if (!orderToDelete) return
    try {
      setFetching(true)
      await api.deleteOrder(orderToDelete.id)
      setOrderToDelete(null)
      if (editing?.id === orderToDelete.id) setEditing(null)
      setNotice("Order moved to Trash.")
      if (trashOpen) await loadTrash()
      await load()
    } catch (err) {
      setError(err.message)
      setFetching(false)
    }
  }

  function toggleSelect(id) {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll() {
    const allSelected = orders.length > 0 && orders.every((o) => selectedIds.has(o.id))
    setSelectedIds(allSelected ? new Set() : new Set(orders.map((o) => o.id)))
  }

  function openExport() {
    setExportCriteria({ ...emptyExportCriteria(), ...filters, status: filter, q: search.trim() })
    setExportOpen(true)
  }

  async function exportExcel(criteria) {
    setExporting(true)
    try {
      await api.exportExcel(criteria)
      setExportOpen(false)
      setNotice("Excel export is ready.")
    } finally {
      setExporting(false)
    }
  }

  async function loadTrash(page = trashPage) {
    setTrashLoading(true)
    try {
      let result = await api.trash(page)
      const pageCount = Math.max(1, Math.ceil(result.total / result.page_size))
      if (page > pageCount) {
        page = pageCount
        result = await api.trash(page)
      }
      setTrashItems(result.items)
      setTrashPage(page)
      setTrashPageCount(pageCount)
    } finally {
      setTrashLoading(false)
    }
  }

  function openTrash() {
    setTrashOpen(true)
    loadTrash(1).catch((err) => setError(err.message))
  }

  async function restoreTrash(id) {
    await api.restoreTrash(id)
    await Promise.all([loadTrash(), load()])
    loadSuggestions()
  }

  async function permanentlyDeleteTrash(ids) {
    const result = await api.purgeTrash(ids)
    await loadTrash()
    return result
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

  function removeFilter(key) {
    const cleared = { [key]: "" }
    if (key === "customer" || key === "brand" || key === "product") cleared[`${key}_exact`] = false
    setFilters((current) => ({ ...current, ...cleared }))
    setFilterDraft((current) => ({ ...current, ...cleared }))
  }

  const activeFilterCount = Object.keys(FILTER_LABELS).filter((key) => filters[key]).length
  const isOverflowFilter = filter === "due_today" || filter === "overdue"
  const activeOverflowTab = OVERFLOW_TABS.find((t) => t.id === filter)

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
      <header className="border-b border-sky-800 bg-gradient-to-r from-slate-950 via-[#123760] to-[#17648e] text-white shadow-lg shadow-sky-950/10">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-4 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/gs-logo.jpg" alt="Graphic Solutions logo" className="size-12 shrink-0 rounded-xl bg-white p-0.5 object-contain shadow-md ring-1 ring-white/30 sm:size-16" />
            <div>
              <h1 className="text-lg leading-tight font-bold tracking-tight sm:text-2xl">Graphic Solutions</h1>
              <p className="mt-0.5 text-[11px] font-semibold tracking-[0.2em] text-cyan-200 uppercase">Worklist</p>
              <p className="mt-1 text-[11px] text-sky-100/75">Signed in as {user}</p>
            </div>
          </div>

          <div className="hidden min-w-0 flex-1 justify-center xl:flex">
            <div className="max-w-md text-left text-[11px] leading-relaxed text-sky-100/80">
              <p><MapPin className="mr-1 inline size-3 text-cyan-300" />Srinivas Gadiraju, 43-105-06, C/O M.V. Ramarao, P&amp;T Colony, Ajith Singh Nagar, Vijayawada – 520015</p>
              <p className="mt-0.5 whitespace-nowrap"><Phone className="mr-1 inline size-3 text-cyan-300" />+91 9849086887</p>
            </div>
          </div>

          {/* Section Switcher */}
          <nav aria-label="Primary sections" className="order-3 flex w-full items-center justify-center gap-1 rounded-xl bg-white/10 p-1 ring-1 ring-white/20 md:order-none md:w-auto">
            <button
              type="button"
              onClick={() => setSection("worklist")}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors md:flex-initial",
                section === "worklist" ? "bg-white font-bold text-slate-900 shadow-sm" : "font-medium text-sky-100 hover:bg-white/15 hover:text-white",
              )}
            >
              <ClipboardList className="size-3.5" />
              Worklist
            </button>
            <button
              type="button"
              onClick={() => setSection("directory")}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors md:flex-initial",
                section === "directory" ? "bg-white font-bold text-slate-900 shadow-sm" : "font-medium text-sky-100 hover:bg-white/15 hover:text-white",
              )}
            >
              <BookUser className="size-3.5" />
              Directory
            </button>
            <button
              type="button"
              onClick={() => setSection("useful")}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors md:flex-initial",
                section === "useful" ? "bg-white font-bold text-slate-900 shadow-sm" : "font-medium text-sky-100 hover:bg-white/15 hover:text-white",
              )}
            >
              <BookOpen className="size-3.5" />
              Useful Info
            </button>
          </nav>

          <div data-tour="top-actions" className="ml-auto flex items-center gap-1 md:ml-0">
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white" onClick={() => setStorageOpen(true)}>
              Storage
            </Button>
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white" onClick={() => setWalkthroughOpen(true)} aria-label="Open walkthrough">
              <CircleHelp />
              <span className="hidden sm:inline">Guide</span>
            </Button>
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white" onClick={openTrash} aria-label="Open trash">
              <Trash2 />
            </Button>
            <Button variant="outline" size="sm" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={openExport} aria-label="Export to Excel">
              <Download />
              <span className="hidden sm:inline">Export Excel</span>
            </Button>
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white" onClick={signOut} aria-label="Switch profile">
              <LogOut />
              <span className="hidden sm:inline">Switch profile</span>
            </Button>
          </div>
        </div>
      </header>

      {section === "directory" && (
        <main className="mx-auto max-w-[1440px] p-4">
          <ContactsDirectory onNotice={setNotice} />
        </main>
      )}

      {section === "useful" && (
        <main className="mx-auto max-w-[1440px] p-4">
          <UsefulInfo onNotice={setNotice} />
        </main>
      )}

      {section === "worklist" && (
        <main className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-6 p-4 lg:grid-cols-[24rem_minmax(0,1fr)] lg:items-start">
          <Card data-tour="new-order" className="min-w-0 border-t-4 border-t-cyan-500 bg-white/95 shadow-lg shadow-slate-900/5 lg:sticky lg:top-4">
            <CardHeader>
              <CardTitle className="text-xl">New order</CardTitle>
              <p className="text-xs text-muted-foreground">Capture the details and add references.</p>
            </CardHeader>
            <CardContent className="min-w-0 px-4 sm:px-6">
              <OrderForm customers={customers} brands={brands} onSubmit={createOrder} />
            </CardContent>
          </Card>

          <section data-tour="orders-list" className="min-w-0 overflow-hidden rounded-xl border border-sky-100 bg-card shadow-lg shadow-slate-900/5">
            <div data-tour="filters-and-search" className="grid gap-3 border-b bg-gradient-to-b from-sky-50/80 to-white p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">Worklist</h2>
                  <p className="text-xs text-muted-foreground">Open an order to see every detail.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedIds.size > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900 shadow-xs">
                      <span>{selectedIds.size} selected</span>
                      <select
                        aria-label="Bulk set status"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) startBulkStatus(e.target.value)
                        }}
                        className="h-7 rounded-md border bg-white px-2 text-xs font-semibold text-slate-900"
                      >
                        <option value="">Set status…</option>
                        <option value="pending">Pending</option>
                        <option value="working">Working</option>
                        <option value="hold">Hold</option>
                        <option value="done">Done</option>
                      </select>
                      <Button size="sm" variant="destructive" className="h-7 px-2.5 text-xs" onClick={startBulkDelete}>
                        Move to Trash
                      </Button>
                      <button
                        type="button"
                        aria-label="Clear selection"
                        onClick={() => setSelectedIds(new Set())}
                        className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  )}
                  {pageInfo && (
                    <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
                      {pageInfo.total} matching
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white/80 p-1 ring-1 ring-sky-100">
                {PRIMARY_TABS.map((f) => (
                  <Button
                    key={f.id}
                    size="sm"
                    variant={filter === f.id ? "default" : "ghost"}
                    className={filter === f.id ? `shadow-sm ${FILTER_STYLES[f.id]}` : "text-slate-600 hover:bg-sky-50 hover:text-primary"}
                    aria-pressed={filter === f.id}
                    onClick={() => {
                      setFilter(f.id)
                      setPage(1)
                      setOverflowOpen(false)
                    }}
                  >
                    {f.label}
                    {f.count && stats && <span className="rounded-full bg-current/10 px-1.5 tabular-nums">{f.count(stats)}</span>}
                  </Button>
                ))}

                {/* ... Overflow button for Due today & Overdue */}
                <div ref={overflowRef} className="relative">
                  <Button
                    size="sm"
                    variant={isOverflowFilter ? "default" : "ghost"}
                    aria-label="More status filters (Due today, Overdue)"
                    aria-expanded={overflowOpen}
                    onClick={() => setOverflowOpen((v) => !v)}
                    className={cn(
                      isOverflowFilter
                        ? `shadow-sm ${FILTER_STYLES[filter]}`
                        : "text-slate-600 hover:bg-sky-50 hover:text-primary",
                    )}
                  >
                    <MoreHorizontal className="size-4" />
                    {activeOverflowTab && (
                      <span>
                        {activeOverflowTab.label}
                        {stats ? ` (${activeOverflowTab.count(stats)})` : ""}
                      </span>
                    )}
                  </Button>
                  {overflowOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-full z-30 mt-1.5 w-48 rounded-xl border bg-white p-1.5 shadow-xl"
                    >
                      {OVERFLOW_TABS.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setFilter(tab.id)
                            setPage(1)
                            setOverflowOpen(false)
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                            filter === tab.id
                              ? tab.id === "overdue"
                                ? "bg-rose-50 text-rose-900"
                                : "bg-amber-50 text-amber-950"
                              : "text-slate-700 hover:bg-slate-50",
                          )}
                        >
                          <span>{tab.label}</span>
                          {stats && (
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[11px] tabular-nums",
                                tab.id === "overdue" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-900",
                              )}
                            >
                              {tab.count(stats)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  type="search"
                  aria-label="Search orders"
                  placeholder="Search customer, brand, product, size, or notes"
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <label htmlFor="orders-sort" className="shrink-0 text-xs font-semibold text-slate-700">Sort</label>
                  <select
                    id="orders-sort"
                    value={sortBy}
                    onChange={(event) => {
                      setSortBy(event.target.value)
                      setSortDirection("asc")
                    }}
                    className="h-9 min-w-0 max-w-44 rounded-lg border bg-white px-2.5 text-xs font-medium"
                  >
                    <option value="default">Order date (default)</option>
                    <option value="order_date">Order date</option>
                    <option value="customer_name">Customer</option>
                    <option value="brand">Brand</option>
                    <option value="product_name">Product</option>
                    <option value="product_size">Size</option>
                    <option value="quantity">Quantity</option>
                    <option value="priority">Priority</option>
                    <option value="order_type">Type</option>
                    <option value="eta">ETA</option>
                    <option value="delivery_date">Delivery date</option>
                  </select>
                  <Button
                    size="sm"
                    variant="outline"
                    className={cn(
                      "h-9 gap-1.5 px-2.5 text-xs font-semibold",
                      sortDirection === "desc" && "border-sky-300 bg-sky-50 text-sky-900",
                    )}
                    aria-label={sortDirection === "asc" ? "Ascending; click for descending" : "Descending; click for ascending"}
                    title={sortDirection === "asc" ? "Ascending; click for descending" : "Descending; click for ascending"}
                    onClick={() => setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"))}
                  >
                    {sortDirection === "asc" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
                    <span>{sortDirection === "asc" ? "Asc" : "Desc"}</span>
                  </Button>
                </div>
                <Button
                  size="sm"
                  variant={filtersOpen || activeFilterCount ? "secondary" : "outline"}
                  className="rounded-lg"
                  onClick={() => setFiltersOpen((open) => !open)}
                  aria-expanded={filtersOpen}
                >
                  <SlidersHorizontal />
                  Filters{activeFilterCount ? ` (${activeFilterCount})` : ""}
                </Button>
              </div>

              {filtersOpen && (
                <form onSubmit={applyFilters} className="grid gap-4 rounded-xl border border-sky-200 bg-sky-50/70 p-3 shadow-inner sm:p-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">Narrow the worklist</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">Combine any fields, then apply them to the list.</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <FilterCombobox label="Customer" placeholder="Any customer" options={customers} value={filterDraft.customer} onChange={(customer, selected) => setFilterDraft((draft) => ({ ...draft, customer, customer_exact: selected }))} />
                    <FilterCombobox label="Brand" placeholder="Any brand" options={brands} value={filterDraft.brand} onChange={(brand, selected) => setFilterDraft((draft) => ({ ...draft, brand, brand_exact: selected }))} />
                    <FilterCombobox label="Product" placeholder="Any product" options={products} value={filterDraft.product} onChange={(product, selected) => setFilterDraft((draft) => ({ ...draft, product, product_exact: selected }))} />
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
                    <FilterField label="Priority">
                      <select value={filterDraft.priority} onChange={(e) => setFilterDraft((v) => ({ ...v, priority: e.target.value }))} className="h-9 w-full rounded-md border bg-card px-3 text-sm">
                        <option value="">All priorities</option>
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </FilterField>
                    <FilterField label="Print colors">
                      <select value={filterDraft.color} onChange={(e) => setFilterDraft((v) => ({ ...v, color: e.target.value }))} className="h-9 w-full rounded-md border bg-card px-3 text-sm">
                        <option value="">All colors</option>
                        <option value="1 Col">1 Col</option>
                        <option value="2 Col">2 Col</option>
                        <option value="4 Col">4 Col</option>
                      </select>
                    </FilterField>
                    <FilterField label="Quantity from">
                      <Input type="number" min="1" max={filterDraft.quantity_max || undefined} inputMode="numeric" value={filterDraft.quantity_min} onChange={(e) => setFilterDraft((v) => ({ ...v, quantity_min: e.target.value }))} />
                    </FilterField>
                    <FilterField label="Quantity to">
                      <Input type="number" min={filterDraft.quantity_min || "1"} inputMode="numeric" value={filterDraft.quantity_max} onChange={(e) => setFilterDraft((v) => ({ ...v, quantity_max: e.target.value }))} />
                    </FilterField>
                    <FilterField label="Order date from">
                      <Input type="date" max={filterDraft.order_date_to || undefined} value={filterDraft.order_date_from} onChange={(e) => setFilterDraft((v) => ({ ...v, order_date_from: e.target.value }))} />
                    </FilterField>
                    <FilterField label="Order date to">
                      <Input type="date" min={filterDraft.order_date_from || undefined} value={filterDraft.order_date_to} onChange={(e) => setFilterDraft((v) => ({ ...v, order_date_to: e.target.value }))} />
                    </FilterField>
                    <FilterField label="ETA from">
                      <Input type="date" max={filterDraft.eta_to || undefined} value={filterDraft.eta_from} onChange={(e) => setFilterDraft((v) => ({ ...v, eta_from: e.target.value }))} />
                    </FilterField>
                    <FilterField label="ETA to">
                      <Input type="date" min={filterDraft.eta_from || undefined} value={filterDraft.eta_to} onChange={(e) => setFilterDraft((v) => ({ ...v, eta_to: e.target.value }))} />
                    </FilterField>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="ghost" onClick={clearFilters}>Clear</Button>
                    <Button type="submit">Show matching orders</Button>
                  </div>
                </form>
              )}

              {activeFilterCount > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-semibold text-slate-600">Active:</span>
                  {Object.entries(filters)
                    .filter(([key, value]) => FILTER_LABELS[key] && value)
                    .map(([key, value]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => removeFilter(key)}
                        aria-label={`Remove ${FILTER_LABELS[key]} filter`}
                        className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white px-2.5 py-1 text-xs text-sky-800 transition-colors hover:bg-sky-100"
                      >
                        {FILTER_LABELS[key]}: {value}
                        <X className="size-3" />
                      </button>
                    ))}
                </div>
              )}
            </div>

            {error && (
              <p role="alert" className="border-b bg-red-50 px-4 py-2 text-sm text-red-800">
                {error}
              </p>
            )}
            {preflightError && (
              <p role="alert" className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900">
                Service check: {preflightError}. Please try again shortly.
              </p>
            )}

            <OrdersTable
              orders={orders}
              filter={filter}
              groupByMonth={sortBy === "order_date" || (sortBy === "default" && filter !== "all" && filter !== "finished")}
              searching={q !== "" || activeFilterCount > 0}
              loading={loading}
              fetching={fetching && !loading}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onToggleSelectAll={toggleSelectAll}
              onStatusSelect={handleStatusSelect}
              onPreview={setEditing}
              onDelete={setOrderToDelete}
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
      )}

      <OrderDetailDialog
        order={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        customers={customers}
        brands={brands}
        onSave={saveEdit}
        onDelete={(order) => {
          setEditing(null)
          setOrderToDelete(order)
        }}
      />

      <StatusTransitionDialog
        open={statusModal !== null}
        targetStatus={statusModal?.targetStatus}
        order={statusModal?.order}
        bulkCount={statusModal?.bulkIds?.length || 0}
        profiles={profiles}
        onProfileAdded={refreshProfiles}
        busy={statusBusy}
        onCancel={() => setStatusModal(null)}
        onConfirm={confirmStatusModal}
      />

      <BulkConfirmDialog
        open={bulkConfirm !== null}
        mode={bulkConfirm?.mode}
        count={bulkConfirm?.ids?.length || 0}
        summaryText={bulkConfirm?.summaryText || ""}
        busy={bulkBusy}
        onCancel={() => setBulkConfirm(null)}
        onConfirm={executeBulkConfirm}
      />

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        values={exportCriteria}
        onChange={setExportCriteria}
        customers={customers}
        brands={brands}
        products={products}
        onExport={exportExcel}
        busy={exporting}
      />

      {notice && (
        <div
          className={`fixed right-4 bottom-4 z-[110] flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${notice.includes("could not upload") ? "border-amber-200 bg-amber-50 text-amber-950" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}
          role="status"
        >
          <span
            className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs text-white ${notice.includes("could not upload") ? "bg-amber-600" : "bg-emerald-600"}`}
          >
            {notice.includes("could not upload") ? "!" : "✓"}
          </span>
          <span className="break-words">{notice}</span>
          <button type="button" aria-label="Dismiss notification" className="ml-1 text-current/70 hover:text-current" onClick={() => setNotice("")}>
            ×
          </button>
        </div>
      )}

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
        page={trashPage}
        pageCount={trashPageCount}
        onPageChange={loadTrash}
        onRestore={restoreTrash}
        onDeleteSelected={permanentlyDeleteTrash}
      />
      {storageOpen && (
        <StorageDialog
          onClose={() => setStorageOpen(false)}
          onOpenTrash={() => {
            setStorageOpen(false)
            openTrash()
          }}
          onOrdersChanged={async () => {
            loadSuggestions()
            await load()
          }}
        />
      )}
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
