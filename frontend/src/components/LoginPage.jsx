import { useEffect, useState } from "react"
import { Pencil, Plus, Trash2, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import ConfirmDialog from "@/components/ConfirmDialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, saveSession } from "@/lib/api"

const AVATAR_COLORS = [
  "bg-blue-100 text-blue-800",
  "bg-violet-100 text-violet-800",
  "bg-emerald-100 text-emerald-800",
  "bg-amber-100 text-amber-900",
  "bg-rose-100 text-rose-800",
]

function colorFor(id) {
  // A profile keeps this colour after it is renamed, and new profiles rotate through the palette.
  return AVATAR_COLORS[(id - 1) % AVATAR_COLORS.length]
}

export default function LoginPage({ onLogin }) {
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState("")
  const [editing, setEditing] = useState(null) // { id, name }
  const [profileToDelete, setProfileToDelete] = useState(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")

  useEffect(() => {
    api
      .profiles()
      .then((list) => {
        setProfiles(list)
        if (list.length === 0) setAdding(true)
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  async function pickProfile(name) {
    setBusy(name)
    setError("")
    try {
      const { token, username } = await api.login(name)
      saveSession(token, username)
      onLogin(username)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy("")
    }
  }

  async function register(e) {
    e.preventDefault()
    const trimmed = newName.trim()
    if (!trimmed) return
    setBusy("__new__")
    setError("")
    try {
      const { token, username } = await api.createProfile(trimmed)
      saveSession(token, username)
      onLogin(username)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy("")
    }
  }

  async function saveEdit(e) {
    e.preventDefault()
    const trimmed = editing.name.trim()
    if (!trimmed) return
    setBusy("__edit__")
    setError("")
    try {
      const updated = await api.updateProfile(editing.id, trimmed)
      setProfiles((list) => list.map((p) => (p.id === updated.id ? updated : p)))
      setEditing(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy("")
    }
  }

  async function removeProfile() {
    if (!profileToDelete) return
    const profile = profileToDelete
    setBusy("__delete__")
    setError("")
    try {
      await api.deleteProfile(profile.id)
      setProfiles((list) => {
        const next = list.filter((p) => p.id !== profile.id)
        if (next.length === 0) setAdding(true)
        return next
      })
      if (editing?.id === profile.id) setEditing(null)
      setProfileToDelete(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy("")
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-md bg-card/92 shadow-xl backdrop-blur-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Who&apos;s using?</CardTitle>
          <CardDescription>Choose your profile to enter, or add your name.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {loading ? (
            <div className="grid gap-3" role="status" aria-label="Loading profiles">
              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-primary">
                <span className="size-2.5 animate-pulse rounded-full bg-primary" />
                Loading team profiles…
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="flex flex-col items-center gap-2.5 rounded-xl border bg-card p-4">
                    <div className="gs-skeleton size-12 rounded-full" />
                    <div className="gs-skeleton h-3.5 w-16 rounded" />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {profiles.map((p) => (
                <div
                  key={p.id}
                  className="group relative flex flex-col items-center gap-2 rounded-xl border bg-card p-4 text-center transition-colors hover:border-primary/50 hover:bg-accent/50"
                >
                  <div className="absolute top-1.5 right-1.5 flex gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                    <button
                      type="button"
                      aria-label={`Edit ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setEditing({ id: p.id, name: p.name })
                        setAdding(false)
                        setError("")
                      }}
                      className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setProfileToDelete(p)
                      }}
                      className="rounded p-1 text-muted-foreground hover:bg-background hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busy !== ""}
                    onClick={() => pickProfile(p.name)}
                    className="flex w-full flex-col items-center gap-2 focus-visible:outline-none disabled:opacity-50"
                  >
                    <span className={`grid size-12 place-items-center rounded-full text-lg font-semibold ${colorFor(p.id)}`}>
                      {p.name.slice(0, 1).toUpperCase() || <User className="size-5" />}
                    </span>
                    <span className="w-full truncate text-sm font-medium">
                      {busy === p.name ? "Opening…" : p.name}
                    </span>
                  </button>
                </div>
              ))}

              {!adding && (
                <button
                  type="button"
                  disabled={busy !== ""}
                  onClick={() => {
                    setAdding(true)
                    setEditing(null)
                    setError("")
                  }}
                  className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center text-muted-foreground transition-colors hover:border-primary/50 hover:bg-accent/30 hover:text-foreground"
                >
                  <span className="grid size-12 place-items-center rounded-full bg-muted">
                    <Plus className="size-5" />
                  </span>
                  <span className="text-sm font-medium">Add profile</span>
                </button>
              )}
            </div>
          )}

          {editing && (
            <form onSubmit={saveEdit} className="grid gap-3 rounded-xl border bg-muted/30 p-4">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-profile-name">Rename profile</Label>
                <Input
                  id="edit-profile-name"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  autoFocus
                  required
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" className="flex-1" disabled={busy !== ""}>
                  {busy === "__edit__" ? "Saving…" : "Save"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setEditing(null)} disabled={busy !== ""}>
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {adding && (
            <form onSubmit={register} className="grid gap-3 rounded-xl border bg-muted/30 p-4">
              <div className="grid gap-1.5">
                <Label htmlFor="new-profile-name">Your name</Label>
                <Input
                  id="new-profile-name"
                  placeholder="e.g. Ramesh"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" className="flex-1" disabled={busy !== ""}>
                  {busy === "__new__" ? "Creating…" : "Continue"}
                </Button>
                {profiles.length > 0 && (
                  <Button type="button" variant="ghost" onClick={() => setAdding(false)} disabled={busy !== ""}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          )}

          {error && (
            <p role="alert" className="text-center text-sm text-destructive">
              {error}
            </p>
          )}

        </CardContent>
      </Card>

      <ConfirmDialog
        open={profileToDelete !== null}
        onOpenChange={(open) => !open && setProfileToDelete(null)}
        title="Delete profile?"
        description={profileToDelete ? `Remove ${profileToDelete.name}'s profile? Their past orders will stay in the tracker.` : ""}
        busy={busy === "__delete__"}
        onConfirm={removeProfile}
      />
    </main>
  )
}
