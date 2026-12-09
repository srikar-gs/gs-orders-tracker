import { useCallback, useEffect, useState } from "react"
import { BookUser, Check, LoaderCircle, Pencil, Plus, Search, Trash2, X } from "lucide-react"
import ConfirmDialog from "@/components/ConfirmDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

function emptyContact() {
  return { name: "", phone: "", email: "", address: "", notes: "" }
}

function DirectorySkeleton() {
  return (
    <div className="divide-y p-4" role="status" aria-label="Loading contacts">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="grid gap-3 py-3 sm:grid-cols-[1.2fr_1fr_1.2fr_1.4fr_1fr_0.7fr] sm:items-center">
          <div className="gs-skeleton h-4 w-36 rounded" />
          <div className="gs-skeleton h-4 w-28 rounded" />
          <div className="gs-skeleton h-4 w-40 rounded" />
          <div className="gs-skeleton h-4 w-44 rounded" />
          <div className="gs-skeleton h-4 w-32 rounded" />
          <div className="gs-skeleton h-8 w-20 justify-self-end rounded" />
        </div>
      ))}
    </div>
  )
}

export default function ContactsDirectory({ onNotice }) {
  const [contacts, setContacts] = useState([])
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState("")

  const [adding, setAdding] = useState(false)
  const [newDraft, setNewDraft] = useState(emptyContact)
  const [editingId, setEditingId] = useState(null)
  const [editDraft, setEditDraft] = useState(emptyContact)
  const [savingId, setSavingId] = useState(null)
  const [toDelete, setToDelete] = useState(null)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const load = useCallback(async () => {
    setFetching(true)
    try {
      const data = await api.contacts(debouncedSearch)
      setContacts(data)
      setError("")
    } catch (err) {
      if (err.status !== 401) setError(err.message)
    } finally {
      setLoading(false)
      setFetching(false)
    }
  }, [debouncedSearch])

  useEffect(() => {
    load()
  }, [load])

  async function saveNew(e) {
    e?.preventDefault()
    if (!newDraft.name.trim()) {
      setError("Enter customer name.")
      return
    }
    setSavingId("__new__")
    setError("")
    try {
      await api.createContact(newDraft)
      setNewDraft(emptyContact())
      setAdding(false)
      onNotice?.("Contact added.")
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingId(null)
    }
  }

  function startEdit(contact) {
    setEditingId(contact.id)
    setEditDraft({
      name: contact.name || "",
      phone: contact.phone || "",
      email: contact.email || "",
      address: contact.address || "",
      notes: contact.notes || "",
    })
    setError("")
  }

  async function saveEdit(id) {
    if (!editDraft.name.trim()) {
      setError("Customer name cannot be empty.")
      return
    }
    setSavingId(id)
    setError("")
    try {
      const updated = await api.updateContact(id, editDraft)
      setContacts((list) => list.map((c) => (c.id === id ? updated : c)))
      setEditingId(null)
      onNotice?.("Contact updated.")
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingId(null)
    }
  }

  async function removeContact() {
    if (!toDelete) return
    setSavingId(toDelete.id)
    setError("")
    try {
      await api.deleteContact(toDelete.id)
      if (editingId === toDelete.id) setEditingId(null)
      setToDelete(null)
      onNotice?.("Contact removed.")
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingId(null)
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-sky-100 bg-card shadow-lg shadow-slate-900/5">
      <div className="grid gap-3 border-b bg-gradient-to-b from-sky-50/80 to-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 place-items-center rounded-xl bg-sky-100 text-primary">
              <BookUser className="size-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-900">Contacts Directory</h2>
              <p className="text-xs text-muted-foreground">
                Customer reference directory — click Edit to modify details right in the table.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64 sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Search contacts"
                placeholder="Search name, phone, email, address…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Button
              size="sm"
              onClick={() => {
                setAdding(true)
                setEditingId(null)
                setError("")
              }}
              disabled={adding}
            >
              <Plus /> Add contact
            </Button>
          </div>
        </div>
      </div>

      {fetching && !loading && (
        <div className="h-1 w-full overflow-hidden bg-sky-100">
          <div className="gs-progress-bar h-full w-1/3 rounded-full bg-primary" />
        </div>
      )}

      {error && (
        <p role="alert" className="border-b bg-red-50 px-4 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      {adding && (
        <form onSubmit={saveNew} className="grid gap-3 border-b bg-sky-50/70 p-4">
          <p className="text-xs font-bold tracking-wider text-sky-900 uppercase">New contact</p>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              aria-label="Customer name"
              placeholder="Customer name *"
              value={newDraft.name}
              onChange={(e) => setNewDraft((d) => ({ ...d, name: e.target.value }))}
              className="font-semibold"
              autoFocus
              required
            />
            <Input
              aria-label="Phone number"
              placeholder="Phone number"
              value={newDraft.phone}
              onChange={(e) => setNewDraft((d) => ({ ...d, phone: e.target.value }))}
            />
            <Input
              aria-label="Email"
              placeholder="Email"
              value={newDraft.email}
              onChange={(e) => setNewDraft((d) => ({ ...d, email: e.target.value }))}
            />
            <Input
              aria-label="Address"
              placeholder="Address"
              value={newDraft.address}
              onChange={(e) => setNewDraft((d) => ({ ...d, address: e.target.value }))}
            />
            <Input
              aria-label="Notes"
              placeholder="Notes"
              value={newDraft.notes}
              onChange={(e) => setNewDraft((d) => ({ ...d, notes: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={savingId === "__new__"} onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={savingId === "__new__"}>
              {savingId === "__new__" ? <LoaderCircle className="animate-spin" /> : <Check />}
              Save contact
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <DirectorySkeleton />
      ) : contacts.length === 0 ? (
        <div className="px-4 py-12 text-center text-sm text-muted-foreground">
          {debouncedSearch ? "No contacts match your search." : "No contacts added yet. Click Add contact to get started."}
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <ul className="divide-y lg:hidden">
            {contacts.map((c, index) => {
              const isEditing = editingId === c.id
              const busy = savingId === c.id
              return (
                <li key={c.id} className={cn("grid gap-2.5 p-4 text-sm", index % 2 && "bg-sky-100/50", isEditing && "bg-sky-50")}>
                  {isEditing ? (
                    <div className="grid gap-2">
                      <Input value={editDraft.name} onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))} className="font-bold" aria-label="Customer name" />
                      <Input value={editDraft.phone} onChange={(e) => setEditDraft((d) => ({ ...d, phone: e.target.value }))} placeholder="Phone" aria-label="Phone number" />
                      <Input value={editDraft.email} onChange={(e) => setEditDraft((d) => ({ ...d, email: e.target.value }))} placeholder="Email" aria-label="Email" />
                      <Textarea rows={2} value={editDraft.address} onChange={(e) => setEditDraft((d) => ({ ...d, address: e.target.value }))} placeholder="Address" aria-label="Address" />
                      <Textarea rows={2} value={editDraft.notes} onChange={(e) => setEditDraft((d) => ({ ...d, notes: e.target.value }))} placeholder="Notes" aria-label="Notes" />
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditingId(null)}>Cancel</Button>
                        <Button size="sm" disabled={busy} onClick={() => saveEdit(c.id)}>
                          {busy ? <LoaderCircle className="animate-spin" /> : <Check />} Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-base font-bold text-slate-950">{c.name}</p>
                          {c.phone && <p className="mt-0.5 font-semibold text-slate-800">{c.phone}</p>}
                          {c.email && <p className="text-xs text-primary">{c.email}</p>}
                        </div>
                        <div className="flex gap-1">
                          <Button size="icon" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => startEdit(c)}><Pencil /></Button>
                          <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => setToDelete(c)}><Trash2 /></Button>
                        </div>
                      </div>
                      {c.address && <p className="whitespace-pre-wrap break-words text-xs text-slate-700">{c.address}</p>}
                      {c.notes && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{c.notes}</p>}
                    </>
                  )}
                </li>
              )
            })}
          </ul>

          {/* Desktop Inline-Editable Table */}
          <div className="hidden lg:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="bg-slate-50/80">
                  <TableHead className="w-[18%]">Customer Name</TableHead>
                  <TableHead className="w-[15%]">Phone Number</TableHead>
                  <TableHead className="w-[18%]">Email</TableHead>
                  <TableHead className="w-[22%]">Address</TableHead>
                  <TableHead className="w-[16%]">Notes</TableHead>
                  <TableHead className="w-[11%] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((c, index) => {
                  const isEditing = editingId === c.id
                  const busy = savingId === c.id
                  return (
                    <TableRow key={c.id} className={cn("align-top", index % 2 && "bg-sky-100/50", isEditing && "bg-sky-50")}>
                      {isEditing ? (
                        <>
                          <TableCell>
                            <Input value={editDraft.name} onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))} className="h-8 font-bold" aria-label="Customer name" />
                          </TableCell>
                          <TableCell>
                            <Input value={editDraft.phone} onChange={(e) => setEditDraft((d) => ({ ...d, phone: e.target.value }))} className="h-8" aria-label="Phone number" />
                          </TableCell>
                          <TableCell>
                            <Input value={editDraft.email} onChange={(e) => setEditDraft((d) => ({ ...d, email: e.target.value }))} className="h-8" aria-label="Email" />
                          </TableCell>
                          <TableCell>
                            <Textarea rows={2} value={editDraft.address} onChange={(e) => setEditDraft((d) => ({ ...d, address: e.target.value }))} className="min-h-14 text-xs" aria-label="Address" />
                          </TableCell>
                          <TableCell>
                            <Textarea rows={2} value={editDraft.notes} onChange={(e) => setEditDraft((d) => ({ ...d, notes: e.target.value }))} className="min-h-14 text-xs" aria-label="Notes" />
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button size="sm" disabled={busy} onClick={() => saveEdit(c.id)}>
                                {busy ? <LoaderCircle className="animate-spin" /> : <Check />} Save
                              </Button>
                              <Button size="icon" variant="ghost" disabled={busy} aria-label="Cancel edit" onClick={() => setEditingId(null)}>
                                <X />
                              </Button>
                            </div>
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="text-sm font-bold text-slate-950">{c.name}</TableCell>
                          <TableCell className="text-xs font-semibold text-slate-800">{c.phone || "—"}</TableCell>
                          <TableCell className="break-all text-xs text-primary">{c.email || "—"}</TableCell>
                          <TableCell className="whitespace-pre-wrap break-words text-xs text-slate-700">{c.address || "—"}</TableCell>
                          <TableCell className="whitespace-pre-wrap break-words text-xs text-slate-700">{c.notes || "—"}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button size="sm" variant="outline" onClick={() => startEdit(c)}>
                                <Pencil /> Edit
                              </Button>
                              <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => setToDelete(c)}>
                                <Trash2 />
                              </Button>
                            </div>
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Delete contact?"
        description={toDelete ? `Remove ${toDelete.name} from the Contacts Directory? Existing orders are unaffected.` : ""}
        busy={savingId === toDelete?.id}
        onConfirm={removeContact}
      />
    </section>
  )
}
