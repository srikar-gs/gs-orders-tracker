const TOKEN_KEY = "orders.token"
const USER_KEY = "orders.user"

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const getUsername = () => localStorage.getItem(USER_KEY)

export function saveSession(token, username) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, username)
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

function describeError(detail, fallback) {
  if (typeof detail === "string") return detail
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0]
    const field = Array.isArray(first.loc) ? first.loc[first.loc.length - 1] : ""
    return field ? `${field}: ${first.msg}` : first.msg
  }
  return fallback
}

async function request(path, { method = "GET", body, raw = false } = {}) {
  const headers = {}
  if (body !== undefined) headers["Content-Type"] = "application/json"
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError("Can't reach the server. Check your internet connection.", 0)
  }

  if (res.status === 401 && token) {
    clearSession()
    window.dispatchEvent(new Event("auth:logout"))
  }
  if (!res.ok) {
    let detail
    try {
      detail = (await res.json()).detail
    } catch {
      /* not JSON */
    }
    throw new ApiError(describeError(detail, res.statusText || "Something went wrong"), res.status)
  }
  if (raw) return res
  if (res.status === 204) return null
  return res.json()
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export const api = {
  profiles: () => request("/profiles"),
  createProfile: (name) => request("/profiles", { method: "POST", body: { name } }),
  updateProfile: (id, name) => request(`/profiles/${id}`, { method: "PATCH", body: { name } }),
  deleteProfile: (id) => request(`/profiles/${id}`, { method: "DELETE" }),
  login: (username) => request("/login", { method: "POST", body: { username } }),
  orders: ({ status, q }) => request(`/orders?${new URLSearchParams({ status, q: q || "" })}`),
  ordersPage: ({ status, q, page, pageSize }) =>
    request(`/orders/page?${new URLSearchParams({ status, q: q || "", page, page_size: pageSize })}`),
  stats: () => request("/stats"),
  customers: () => request("/customers"),
  createOrder: (order) => request("/orders", { method: "POST", body: order }),
  updateOrder: (id, changes) => request(`/orders/${id}`, { method: "PATCH", body: changes }),
  deleteOrder: (id) => request(`/orders/${id}`, { method: "DELETE" }),
  async exportExcel({ status, q }) {
    const res = await request(`/orders/export?${new URLSearchParams({ status, q: q || "" })}`, { raw: true })
    const disposition = res.headers.get("Content-Disposition") || ""
    const filename = /filename="([^"]+)"/.exec(disposition)?.[1] || "orders.xlsx"
    downloadBlob(await res.blob(), filename)
  },
}
