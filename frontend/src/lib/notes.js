const ORDER_MARKER = "Order notes:\n"
const ADJUSTMENT_MARKER = "\n\nAdjustment details:\n"

export function splitNotes(value = "") {
  const raw = value.trim()
  if (!raw.startsWith(ORDER_MARKER) || !raw.includes(ADJUSTMENT_MARKER)) {
    return { orderNotes: raw, adjustmentNotes: "" }
  }
  const [orderNotes, adjustmentNotes] = raw.slice(ORDER_MARKER.length).split(ADJUSTMENT_MARKER, 2)
  return { orderNotes: orderNotes.trim(), adjustmentNotes: adjustmentNotes.trim() }
}

export function combineNotes(orderNotes, adjustmentNotes) {
  const order = orderNotes.trim()
  const adjustment = adjustmentNotes.trim()
  if (!adjustment) return order
  return `${ORDER_MARKER}${order}${ADJUSTMENT_MARKER}${adjustment}`
}

export function notesSummary(value) {
  const { orderNotes, adjustmentNotes } = splitNotes(value)
  return [orderNotes, adjustmentNotes && `Adjustment: ${adjustmentNotes}`].filter(Boolean).join("\n")
}
