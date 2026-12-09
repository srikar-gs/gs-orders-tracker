import { useCallback, useEffect, useRef, useState } from "react"
import { BookOpen, Bold, Check, Columns3, Italic, List, ListOrdered, LoaderCircle, Plus, Redo2, Rows3, Search, Table2, Trash2, Underline, Undo2 } from "lucide-react"
import ConfirmDialog from "@/components/ConfirmDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 8
const MAX_HISTORY = 50
const TYPING_SNAPSHOT_MS = 500

function placeCaretAtEnd(el) {
  if (!el) return
  el.focus()
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  const sel = window.getSelection()
  if (sel) {
    sel.removeAllRanges()
    sel.addRange(range)
  }
}

function UsefulSkeleton() {
  return (
    <div className="grid gap-2.5" role="status" aria-label="Loading useful info">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="grid gap-2 rounded-xl border p-3">
          <div className="gs-skeleton h-4 w-40 rounded" />
          <div className="gs-skeleton h-3 w-56 rounded" />
        </div>
      ))}
    </div>
  )
}

function getSelectedTableCell(editorEl) {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount || !editorEl) return null
  let node = sel.anchorNode
  while (node && node !== editorEl) {
    if (node.nodeType === 1 && (node.tagName === "TD" || node.tagName === "TH")) {
      return node
    }
    node = node.parentNode
  }
  return editorEl.querySelector("td, th")
}

export default function UsefulInfo({ onNotice }) {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState("")

  const [selectedId, setSelectedId] = useState(null) // null or "new" or number
  const [title, setTitle] = useState("")
  const [editorVersion, setEditorVersion] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toDelete, setToDelete] = useState(null)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  const editorRef = useRef(null)
  const initialHtmlRef = useRef("")
  const historyRef = useRef({ stack: ["<p></p>"], index: 0 })
  const typingTimerRef = useRef(null)
  const pendingTypingRef = useRef(false)

  const clearTypingTimer = useCallback(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current)
      typingTimerRef.current = null
    }
  }, [])

  const syncHistoryButtons = useCallback(() => {
    const { stack, index } = historyRef.current
    setCanUndo(index > 0 || pendingTypingRef.current)
    setCanRedo(index < stack.length - 1)
  }, [])

  const resetHistory = useCallback(
    (html) => {
      clearTypingTimer()
      pendingTypingRef.current = false
      historyRef.current = { stack: [String(html || "<p></p>")], index: 0 }
      setCanUndo(false)
      setCanRedo(false)
    },
    [clearTypingTimer],
  )

  const pushSnapshot = useCallback(
    (html) => {
      const value = String(html ?? "")
      const { stack, index } = historyRef.current
      if (value === stack[index]) return false
      const nextStack = stack.slice(0, index + 1)
      nextStack.push(value)
      if (nextStack.length > MAX_HISTORY) nextStack.shift()
      historyRef.current = { stack: nextStack, index: nextStack.length - 1 }
      return true
    },
    [],
  )

  const commitSnapshot = useCallback(() => {
    clearTypingTimer()
    pendingTypingRef.current = false
    if (editorRef.current) {
      pushSnapshot(editorRef.current.innerHTML)
    }
    syncHistoryButtons()
  }, [clearTypingTimer, pushSnapshot, syncHistoryButtons])

  useEffect(() => () => clearTypingTimer(), [clearTypingTimer])

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(timer)
  }, [search])

  const load = useCallback(async () => {
    setFetching(true)
    try {
      const result = await api.usefulInfoPage({ q: debouncedSearch, page, pageSize: PAGE_SIZE })
      setItems(result.items)
      setTotal(result.total)
      setError("")
      setSelectedId((current) => {
        if (current === "new") return "new"
        if (current && result.items.some((item) => item.id === current)) return current
        return result.items[0]?.id ?? null
      })
    } catch (err) {
      if (err.status !== 401) setError(err.message)
    } finally {
      setLoading(false)
      setFetching(false)
    }
  }, [debouncedSearch, page])

  useEffect(() => {
    load()
  }, [load])

  const selectedEntry = typeof selectedId === "number" ? items.find((item) => item.id === selectedId) : null

  useEffect(() => {
    if (selectedId === "new") {
      setTitle("")
      initialHtmlRef.current = "<p></p>"
      resetHistory("<p></p>")
      setEditorVersion((v) => v + 1)
      setDirty(false)
    } else if (selectedEntry) {
      const html = selectedEntry.content_html || "<p></p>"
      setTitle(selectedEntry.title)
      initialHtmlRef.current = html
      resetHistory(html)
      setEditorVersion((v) => v + 1)
      setDirty(false)
    } else {
      resetHistory("<p></p>")
    }
  }, [selectedId, selectedEntry?.id, resetHistory])

  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.innerHTML = initialHtmlRef.current
    }
  }, [editorVersion])

  function startNew() {
    setSelectedId("new")
    setTitle("")
    initialHtmlRef.current = "<p></p>"
    resetHistory("<p></p>")
    setEditorVersion((v) => v + 1)
    setDirty(false)
    setError("")
  }

  function handleEditorInput() {
    setDirty((prev) => (prev ? prev : true))
    if (!pendingTypingRef.current) {
      pendingTypingRef.current = true
      setCanUndo(true)
    }
    clearTypingTimer()
    typingTimerRef.current = setTimeout(() => {
      typingTimerRef.current = null
      commitSnapshot()
    }, TYPING_SNAPSHOT_MS)
  }

  function handleUndo() {
    clearTypingTimer()
    if (pendingTypingRef.current && editorRef.current) {
      pendingTypingRef.current = false
      pushSnapshot(editorRef.current.innerHTML)
    }
    const { stack, index } = historyRef.current
    if (index <= 0) {
      syncHistoryButtons()
      return
    }
    const nextIndex = index - 1
    historyRef.current = { stack, index: nextIndex }
    if (editorRef.current) {
      editorRef.current.innerHTML = stack[nextIndex]
      placeCaretAtEnd(editorRef.current)
    }
    setDirty((prev) => (prev ? prev : true))
    syncHistoryButtons()
  }

  function handleRedo() {
    clearTypingTimer()
    pendingTypingRef.current = false
    const { stack, index } = historyRef.current
    if (index >= stack.length - 1) {
      syncHistoryButtons()
      return
    }
    const nextIndex = index + 1
    historyRef.current = { stack, index: nextIndex }
    if (editorRef.current) {
      editorRef.current.innerHTML = stack[nextIndex]
      placeCaretAtEnd(editorRef.current)
    }
    setDirty((prev) => (prev ? prev : true))
    syncHistoryButtons()
  }

  function handleEditorKeyDown(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return
    const key = e.key.toLowerCase()
    if (key === "z" && !e.shiftKey) {
      e.preventDefault()
      handleUndo()
    } else if ((key === "z" && e.shiftKey) || (key === "y" && !e.shiftKey)) {
      e.preventDefault()
      handleRedo()
    }
  }

  function execFormat(command) {
    if (pendingTypingRef.current) commitSnapshot()
    editorRef.current?.focus()
    document.execCommand(command, false)
    setDirty((prev) => (prev ? prev : true))
    commitSnapshot()
  }

  function insertTable() {
    if (pendingTypingRef.current) commitSnapshot()
    editorRef.current?.focus()
    const tableHtml =
      '<table><thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead>' +
      '<tbody><tr><td>Item</td><td>Size / Value</td><td>Notes</td></tr>' +
      '<tr><td></td><td></td><td></td></tr></tbody></table><p><br></p>'
    document.execCommand("insertHTML", false, tableHtml)
    setDirty((prev) => (prev ? prev : true))
    commitSnapshot()
  }

  function addTableRow() {
    const cell = getSelectedTableCell(editorRef.current)
    const row = cell?.closest("tr")
    const table = cell?.closest("table")
    if (!table || !row) return
    if (pendingTypingRef.current) commitSnapshot()
    const colCount = row.children.length || 1
    const newRow = document.createElement("tr")
    for (let i = 0; i < colCount; i++) {
      const td = document.createElement("td")
      td.innerHTML = "<br>"
      newRow.appendChild(td)
    }
    const tbody = table.querySelector("tbody") || table
    if (row.parentNode === tbody) row.after(newRow)
    else tbody.appendChild(newRow)
    setDirty((prev) => (prev ? prev : true))
    commitSnapshot()
  }

  function addTableColumn() {
    const cell = getSelectedTableCell(editorRef.current)
    const table = cell?.closest("table")
    if (!table) return
    if (pendingTypingRef.current) commitSnapshot()
    for (const tr of table.querySelectorAll("tr")) {
      const isHeader = tr.parentNode?.tagName === "THEAD" || tr.firstElementChild?.tagName === "TH"
      const el = document.createElement(isHeader ? "th" : "td")
      el.textContent = isHeader ? "Header" : ""
      if (!isHeader) el.innerHTML = "<br>"
      tr.appendChild(el)
    }
    setDirty((prev) => (prev ? prev : true))
    commitSnapshot()
  }

  function deleteTableRow() {
    const cell = getSelectedTableCell(editorRef.current)
    const row = cell?.closest("tr")
    const table = cell?.closest("table")
    if (!table || !row) return
    if (pendingTypingRef.current) commitSnapshot()
    if (table.querySelectorAll("tr").length <= 1) table.remove()
    else row.remove()
    setDirty((prev) => (prev ? prev : true))
    commitSnapshot()
  }

  async function saveEntry(e) {
    e?.preventDefault()
    if (!title.trim()) {
      setError("Enter a title for this entry.")
      return
    }
    setSaving(true)
    setError("")
    const html = editorRef.current?.innerHTML || ""
    try {
      if (selectedId === "new" || !selectedEntry) {
        const created = await api.createUsefulInfo({ title: title.trim(), content_html: html })
        setSelectedId(created.id)
        setDirty(false)
        onNotice?.("Useful info saved.")
      } else {
        const updated = await api.updateUsefulInfo(selectedEntry.id, { title: title.trim(), content_html: html })
        setItems((list) => list.map((item) => (item.id === updated.id ? updated : item)))
        setDirty(false)
        onNotice?.("Useful info updated.")
      }
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function removeEntry() {
    if (!toDelete) return
    setSaving(true)
    setError("")
    try {
      await api.deleteUsefulInfo(toDelete.id)
      if (selectedId === toDelete.id) setSelectedId(null)
      setToDelete(null)
      onNotice?.("Entry deleted.")
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="grid gap-5 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
      {/* Left list + Search + Pagination */}
      <section className="overflow-hidden rounded-xl border border-sky-100 bg-card shadow-lg shadow-slate-900/5">
        <div className="grid gap-3 border-b bg-gradient-to-b from-sky-50/80 to-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="size-5 text-primary" />
              <h2 className="text-lg font-bold tracking-tight text-slate-900">Useful Info</h2>
            </div>
            <Button size="sm" onClick={startNew}>
              <Plus /> New entry
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search useful info"
              placeholder="Search notes & tables…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {fetching && !loading && (
          <div className="h-1 w-full overflow-hidden bg-sky-100">
            <div className="gs-progress-bar h-full w-1/3 rounded-full bg-primary" />
          </div>
        )}

        <div className="p-3">
          {loading ? (
            <UsefulSkeleton />
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              {debouncedSearch ? "No entries match your search." : "No useful info entries yet. Click New entry to add notes or tables."}
            </div>
          ) : (
            <ul className="grid gap-2">
              {items.map((item) => {
                const active = selectedId === item.id
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={cn(
                        "w-full rounded-xl border p-3 text-left transition-colors",
                        active ? "border-primary bg-sky-50 shadow-xs" : "bg-white hover:bg-slate-50",
                      )}
                    >
                      <p className="truncate text-sm font-bold text-slate-900">{item.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {item.plain_text || "Empty note"}
                      </p>
                      <p className="mt-1.5 text-[0.6875rem] text-slate-500">
                        Updated {formatDay(item.updated_at.slice(0, 10))}
                        {item.updated_by && ` · ${item.updated_by}`}
                      </p>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {total > PAGE_SIZE && (
          <nav aria-label="Useful info pages" className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
            <span>
              Page {page} of {pageCount} ({total})
            </span>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Prev
              </Button>
              <Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </nav>
        )}
      </section>

      {/* Right Rich Notes & Table Editor */}
      <section className="overflow-hidden rounded-xl border border-sky-100 bg-card shadow-lg shadow-slate-900/5">
        {!selectedEntry && selectedId !== "new" ? (
          <div className="grid place-items-center p-12 text-center">
            <div className="max-w-sm space-y-3">
              <BookOpen className="mx-auto size-10 text-primary/70" />
              <h3 className="text-base font-bold text-slate-900">Select or create an entry</h3>
              <p className="text-sm text-muted-foreground">
                Add shared paper rates, lamination instructions, machine specs, or structured reference tables.
              </p>
              <Button onClick={startNew}>
                <Plus /> Create first entry
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={saveEntry} className="grid">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-gradient-to-b from-sky-50/80 to-white p-4">
              <div className="min-w-0 flex-1">
                <Input
                  aria-label="Entry title"
                  placeholder="Entry title (e.g. Board & Paper Rates)"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value)
                    setDirty(true)
                  }}
                  className="text-base font-bold text-slate-950"
                  required
                />
              </div>
              <div className="flex items-center gap-2">
                {selectedEntry && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={saving}
                    onClick={() => setToDelete(selectedEntry)}
                  >
                    <Trash2 /> Delete
                  </Button>
                )}
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? <LoaderCircle className="animate-spin" /> : <Check />}
                  {saving ? "Saving…" : dirty || selectedId === "new" ? "Save changes" : "Saved"}
                </Button>
              </div>
            </div>

            {error && (
              <p role="alert" className="border-b bg-red-50 px-4 py-2 text-sm text-red-800">
                {error}
              </p>
            )}

            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center gap-1.5 border-b bg-slate-50 px-4 py-2">
              <Button type="button" size="sm" variant="outline" className="h-8 px-2.5" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={handleUndo}>
                <Undo2 className="size-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-8 px-2.5" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!canRedo} onClick={handleRedo}>
                <Redo2 className="size-3.5" />
              </Button>
              <span className="mx-1 h-5 w-px bg-border" />
              <Button type="button" size="sm" variant="outline" className="h-8 px-2.5" title="Bold" onClick={() => execFormat("bold")}>
                <Bold className="size-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-8 px-2.5" title="Italic" onClick={() => execFormat("italic")}>
                <Italic className="size-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-8 px-2.5" title="Underline" onClick={() => execFormat("underline")}>
                <Underline className="size-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-8 px-2.5" title="Bullet list" onClick={() => execFormat("insertUnorderedList")}>
                <List className="size-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-8 px-2.5" title="Numbered list" onClick={() => execFormat("insertOrderedList")}>
                <ListOrdered className="size-3.5" />
              </Button>
              <span className="mx-1 h-5 w-px bg-border" />
              <Button type="button" size="sm" variant="secondary" className="h-8" onClick={insertTable}>
                <Table2 className="size-3.5" /> Insert Table
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={addTableRow}>
                <Rows3 className="size-3.5" /> + Row
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={addTableColumn}>
                <Columns3 className="size-3.5" /> + Col
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 text-xs text-destructive" onClick={deleteTableRow}>
                Remove Row
              </Button>
            </div>

            <div className="p-4">
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                aria-label="Useful info content editor"
                onInput={handleEditorInput}
                onKeyDown={handleEditorKeyDown}
                className="min-h-[21.25rem] rounded-xl border bg-white p-4 text-sm leading-relaxed text-slate-900 outline-none focus:border-ring focus:ring-[3px] focus:ring-ring/30 [&_li]:ml-5 [&_ol]:list-decimal [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:p-2 [&_th]:text-left [&_th]:font-semibold [&_ul]:list-disc"
              />
            </div>
          </form>
        )}
      </section>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Delete entry?"
        description={toDelete ? `Permanently delete "${toDelete.title}" from Useful Info?` : ""}
        busy={saving}
        onConfirm={removeEntry}
      />
    </div>
  )
}
