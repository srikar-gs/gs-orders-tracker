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
  if (detail?.checks) {
    const failures = []
    if (detail.checks.database === false) failures.push("Order database")
    if (detail.checks.object_storage === false) failures.push("File storage")
    if (failures.length) return `${failures.join(" and ")} unavailable`
  }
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

async function uploadAttachment(orderId, file, onProgress) {
  const token = getToken()
  const form = new FormData()
  form.append("file", file)
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open("POST", `/api/orders/${orderId}/attachments`)
    if (token) request.setRequestHeader("Authorization", `Bearer ${token}`)
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100)) }
    request.onerror = () => reject(new ApiError("Can't reach the server while uploading the file.", 0))
    request.onload = () => {
      let data = {}
      try { data = JSON.parse(request.responseText) } catch { /* response was not JSON */ }
      if (request.status === 401 && token) {
        clearSession()
        window.dispatchEvent(new Event("auth:logout"))
      }
      if (request.status < 200 || request.status >= 300) reject(new ApiError(describeError(data.detail, "Could not upload the file"), request.status))
      else { onProgress?.(100); resolve(data) }
    }
    request.send(form)
  })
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
  ordersPage: ({ status, q, page, pageSize, filters, sortBy, sortDirection }) => {
    const params = new URLSearchParams({ status, q: q || "", page, page_size: pageSize, sort_by: sortBy, sort_direction: sortDirection })
    Object.entries(filters || {}).forEach(([key, value]) => {
      if (value !== "" && value !== null && value !== undefined) params.set(key, value)
    })
    return request(`/orders/page?${params}`)
  },
  stats: () => request("/stats"),
  customers: () => request("/customers"),
  brands: () => request("/brands"),
  products: () => request("/products"),
  sizes: () => request("/sizes"),
  trash: (page = 1) => request(`/trash/page?page=${page}`),
  restoreTrash: (id) => request(`/trash/${id}/restore`, { method: "POST" }),
  purgeTrash: (ids) => request("/trash/purge", { method: "POST", body: { ids } }),
  storageUsage: () => request("/maintenance/usage"),
  bucketUsage: () => request("/maintenance/bucket"),
  previewCleanup: (cutoff) => request(`/maintenance/completed?${new URLSearchParams({ cutoff })}`),
  archiveCompleted: (cutoff, orderIds) => request("/maintenance/completed", { method: "POST", body: { cutoff, order_ids: orderIds } }),
  retryFileCleanup: () => request("/maintenance/retry-files", { method: "POST" }),
  createOrder: (order) => request("/orders", { method: "POST", body: order }),
  createOrdersBulk: (orders) => request("/orders/bulk", { method: "POST", body: { orders } }),
  uploadAttachment,
  preflight: () => request("/preflight"),
  updateOrder: (id, changes) => request(`/orders/${id}`, { method: "PATCH", body: changes }),
  deleteOrder: (id) => request(`/orders/${id}`, { method: "DELETE" }),
  bulkStatus: (payload) => request("/orders/bulk-status", { method: "POST", body: payload }),
  bulkDelete: (ids) => request("/orders/bulk-delete", { method: "POST", body: { ids } }),
  contacts: (q = "") => request(`/contacts${q ? `?${new URLSearchParams({ q })}` : ""}`),
  createContact: (contact) => request("/contacts", { method: "POST", body: contact }),
  updateContact: (id, changes) => request(`/contacts/${id}`, { method: "PATCH", body: changes }),
  deleteContact: (id) => request(`/contacts/${id}`, { method: "DELETE" }),
  usefulInfoPage: ({ q = "", page = 1, pageSize = 10 } = {}) =>
    request(`/useful-info?${new URLSearchParams({ q: q || "", page, page_size: pageSize })}`),
  createUsefulInfo: (entry) => request("/useful-info", { method: "POST", body: entry }),
  updateUsefulInfo: (id, changes) => request(`/useful-info/${id}`, { method: "PATCH", body: changes }),
  deleteUsefulInfo: (id) => request(`/useful-info/${id}`, { method: "DELETE" }),
  async exportExcel(criteria) {
    const params = new URLSearchParams()
    Object.entries(criteria).forEach(([key, value]) => {
      if (value !== "" && value !== null && value !== undefined) params.set(key, String(value))
    })
    const res = await request(`/orders/export?${params}`, { raw: true })
    if (res.headers.get("X-Order-Count") === "0") throw new ApiError("No orders match these export selections. Try a wider date range or fewer filters.", 0)
    const disposition = res.headers.get("Content-Disposition") || ""
    const filename = /filename="([^"]+)"/.exec(disposition)?.[1] || "orders.xlsx"
    downloadBlob(await res.blob(), filename)
  },
}
