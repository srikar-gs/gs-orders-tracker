// Today as YYYY-MM-DD in the browser's own timezone (what the person at the shop sees on the wall calendar).
export function todayISO() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

const wholeRupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })
const withPaise = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ₹12,500 for whole amounts, ₹99.50 when there are paise.
export function formatMoney(n) {
  const value = n ?? 0
  return Number.isInteger(value) ? wholeRupees.format(value) : withPaise.format(value)
}

export function formatDay(iso) {
  if (!iso) return "—"
  const [y, m, d] = iso.split("-").map(Number)
  const date = new Date(y, m - 1, d)
  const sameYear = y === new Date().getFullYear()
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  })
}

// "none" | "done" | "overdue" | "today" | "upcoming"
export function etaState(order, today) {
  if (!order.eta) return "none"
  if (order.finished) return "done"
  if (order.eta < today) return "overdue"
  if (order.eta === today) return "today"
  return "upcoming"
}
