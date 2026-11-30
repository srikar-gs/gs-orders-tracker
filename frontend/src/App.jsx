import { useCallback, useEffect, useRef, useState } from "react"
import { Download, LogOut, Search } from "lucide-react"
import LoginPage from "@/components/LoginPage"
import OrderForm from "@/components/OrderForm"
import OrdersTable from "@/components/OrdersTable"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
const REFRESH_MS = 20_000 // everyone's screen picks up new orders within ~20 seconds
const LIST_LIMIT = 300 // keep in sync with the API default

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
  const [orders, setOrders] = useState([])
  const [stats, setStats] = useState(null)
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [editing, setEditing] = useState(null)
  const [exporting, setExporting] = useState(false)
  const latest = useRef(0)

  const load = useCallback(async () => {
    const id = ++latest.current // ignore answers that arrive after a newer request
    try {
      const [list, counts] = await Promise.all([api.orders({ status: filter, q }), api.stats()])
      if (id !== latest.current) return
      setOrders(list)
      setStats(counts)
      setError("")
    } catch (err) {
      if (id === latest.current && err.status !== 401) setError(err.message)
    } finally {
      if (id === latest.current) setLoading(false)
    }
  }, [filter, q])

  useEffect(() => {
    load()
    const timer = setInterval(load, REFRESH_MS)
    const onVisible = () => document.visibilityState === "visible" && load()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [load])

  const loadCustomers = useCallback(() => api.customers().then(setCustomers).catch(() => {}), [])
  useEffect(() => {
    loadCustomers()
  }, [loadCustomers])

  async function createOrder(payload) {
    await api.createOrder(payload)
    loadCustomers()
    if (filter === "finished") setFilter("pending") // the new order would be invisible there
    else await load()
  }

  async function saveEdit(payload) {
    await api.updateOrder(editing.id, payload)
    setEditing(null)
    loadCustomers()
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

  async function removeOrder(order) {
    if (!window.confirm(`Delete the order for ${order.customer_name}? This can't be undone.`)) return
    try {
      await api.deleteOrder(order.id)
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

  function signOut() {
    clearSession()
    onLogout()
  }

  return (
    <div className="min-h-dvh">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-lg leading-tight font-semibold">Orders</h1>
            <p className="text-xs text-muted-foreground">Signed in as {user}</p>
          </div>
          <div className="flex items-center gap-1">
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
        <Card className="lg:sticky lg:top-4">
          <CardHeader>
            <CardTitle>New order</CardTitle>
          </CardHeader>
          <CardContent>
            <OrderForm customers={customers} onSubmit={createOrder} />
          </CardContent>
        </Card>

        <section className="min-w-0 rounded-xl border bg-card">
          <div className="grid gap-3 border-b p-3 sm:p-4">
            <div className="flex gap-1 overflow-x-auto">
              {FILTERS.map((f) => (
                <Button
                  key={f.id}
                  size="sm"
                  variant={filter === f.id ? "default" : "ghost"}
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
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
                placeholder="Search customer, product, size or details"
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="border-b bg-red-50 px-4 py-2 text-sm text-red-800">
              {error}
            </p>
          )}

          <OrdersTable
            orders={orders}
            filter={filter}
            searching={q !== ""}
            loading={loading}
            onToggle={toggleFinished}
            onEdit={setEditing}
            onDelete={removeOrder}
          />

          {orders.length >= LIST_LIMIT && (
            <p className="border-t px-4 py-3 text-center text-xs text-muted-foreground">
              Showing the first {LIST_LIMIT} orders. Use search to find older ones.
            </p>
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
            <OrderForm key={editing.id} initial={editing} customers={customers} onSubmit={saveEdit} submitLabel="Save changes" />
          )}
        </DialogContent>
      </Dialog>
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

  return user ? <Dashboard user={user} onLogout={() => setUser(null)} /> : <LoginPage onLogin={setUser} />
}
