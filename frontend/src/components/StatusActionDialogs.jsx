import { useEffect, useState } from "react"
import { AlertTriangle, Check, LoaderCircle, Plus, UserCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import { todayISO } from "@/lib/format"
import { cn } from "@/lib/utils"

function ProfileChipPicker({ label, profiles = [], selected = [], onChange, onProfileAdded, required = false }) {
  const [newName, setNewName] = useState("")
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState("")

  // Include any historical snapshot names that are no longer in active profiles
  const allChoices = [...profiles.map((p) => p.name)]
  for (const name of selected) {
    if (!allChoices.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
      allChoices.push(name)
    }
  }

  function toggleName(name) {
    const exists = selected.some((item) => item.toLowerCase() === name.toLowerCase())
    if (exists) {
      onChange(selected.filter((item) => item.toLowerCase() !== name.toLowerCase()))
    } else {
      onChange([...selected, name])
    }
  }

  async function addPerson() {
    const trimmed = newName.trim()
    if (!trimmed || adding) return
    setAdding(true)
    setAddError("")
    try {
      const created = await api.createProfile(trimmed)
      const createdName = created.username
      await onProfileAdded?.()
      if (!selected.some((item) => item.toLowerCase() === createdName.toLowerCase())) {
        onChange([...selected, createdName])
      }
      setNewName("")
    } catch (err) {
      // If profile already exists (409), refresh profiles and select matching name
      if (err.status === 409) {
        const refreshed = await onProfileAdded?.()
        const match = (refreshed || profiles).find((p) => p.name.toLowerCase() === trimmed.toLowerCase())
        if (match && !selected.some((item) => item.toLowerCase() === match.name.toLowerCase())) {
          onChange([...selected, match.name])
        }
        setNewName("")
      } else {
        setAddError(err.message)
      }
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="grid gap-2">
      <Label className="font-semibold text-slate-800">
        {label} {required && <span className="text-rose-600">*</span>}
      </Label>
      <div className="flex flex-wrap gap-1.5 rounded-lg border bg-slate-50/70 p-2.5">
        {allChoices.length === 0 ? (
          <span className="text-xs text-muted-foreground">No profiles yet. Add a person below.</span>
        ) : (
          allChoices.map((name) => {
            const active = selected.some((item) => item.toLowerCase() === name.toLowerCase())
            return (
              <button
                key={name}
                type="button"
                aria-pressed={active}
                onClick={() => toggleName(name)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:border-primary/40 hover:bg-sky-50",
                )}
              >
                {active && <Check className="size-3.5" />}
                {name}
              </button>
            )
          })
        )}
      </div>
      <div className="flex items-center gap-2">
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              addPerson()
            }
          }}
          aria-label="Add person name"
          className="h-8 text-sm"
        />
        <Button type="button" size="sm" variant="outline" disabled={adding || !newName.trim()} onClick={addPerson}>
          {adding ? <LoaderCircle className="animate-spin" /> : <Plus />}
          Add person
        </Button>
      </div>
      {addError && <p role="alert" className="text-xs text-destructive">{addError}</p>}
    </div>
  )
}

export function StatusTransitionDialog({
  open,
  targetStatus,
  order,
  bulkCount = 0,
  profiles = [],
  onProfileAdded,
  onCancel,
  onConfirm,
  busy = false,
}) {
  const isBulk = bulkCount > 0
  const [assignedTo, setAssignedTo] = useState([])
  const [workingNotes, setWorkingNotes] = useState("")
  const [holdReason, setHoldReason] = useState("")
  const [deliveryDate, setDeliveryDate] = useState(todayISO())
  const [deliveredBy, setDeliveredBy] = useState([])
  const [gsCode, setGsCode] = useState("")
  const [deliveryNotes, setDeliveryNotes] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (!open) return
    setError("")
    if (order && !isBulk) {
      setAssignedTo(Array.isArray(order.assigned_to) ? order.assigned_to : [])
      setWorkingNotes(order.working_notes || "")
      setHoldReason(order.hold_reason || "")
      setDeliveryDate(order.delivery_date || todayISO())
      setDeliveredBy(Array.isArray(order.delivered_by) ? order.delivered_by : [])
      setGsCode(order.gs_code || "")
      setDeliveryNotes(order.delivery_notes || "")
    } else {
      setAssignedTo([])
      setWorkingNotes("")
      setHoldReason("")
      setDeliveryDate(todayISO())
      setDeliveredBy([])
      setGsCode("")
      setDeliveryNotes("")
    }
  }, [open, order, isBulk, targetStatus])

  if (!open || !targetStatus) return null

  const titles = {
    working: isBulk ? `Set ${bulkCount} orders to Working` : "Who is working on it?",
    hold: isBulk ? `Put ${bulkCount} orders on Hold` : "Put order on Hold",
    done: isBulk ? `Mark ${bulkCount} orders Done` : "Mark order Done",
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError("")
    if (targetStatus === "working") {
      if (assignedTo.length === 0) {
        setError("Select at least one person working on this order.")
        return
      }
      await onConfirm({
        status: "working",
        assigned_to: assignedTo,
        working_notes: workingNotes.trim(),
      })
    } else if (targetStatus === "hold") {
      await onConfirm({
        status: "hold",
        hold_reason: holdReason.trim(),
      })
    } else if (targetStatus === "done") {
      const payload = {
        status: "done",
        delivery_date: deliveryDate || todayISO(),
        delivered_by: deliveredBy,
        delivery_notes: deliveryNotes.trim(),
      }
      if (!isBulk) payload.gs_code = gsCode.trim()
      await onConfirm(payload)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value && !busy) onCancel() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-lg bg-sky-100 text-primary">
              <UserCheck className="size-4" />
            </span>
            <div>
              <DialogTitle>{titles[targetStatus]}</DialogTitle>
              {order && !isBulk && (
                <DialogDescription>{order.customer_name}{order.product_name ? ` · ${order.product_name}` : ""}</DialogDescription>
              )}
              {isBulk && (
                <DialogDescription>Applies to {bulkCount} selected {bulkCount === 1 ? "order" : "orders"}.</DialogDescription>
              )}
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid gap-4">
          {targetStatus === "working" && (
            <>
              <ProfileChipPicker
                label="Who is working on it?"
                profiles={profiles}
                selected={assignedTo}
                onChange={setAssignedTo}
                onProfileAdded={onProfileAdded}
                required
              />
              <div className="grid gap-1.5">
                <Label htmlFor="working-notes" className="font-semibold text-slate-800">Working notes (optional)</Label>
                <Textarea
                  id="working-notes"
                  rows={3}
                  value={workingNotes}
                  onChange={(e) => setWorkingNotes(e.target.value)}
                />
              </div>
            </>
          )}

          {targetStatus === "hold" && (
            <div className="grid gap-1.5">
              <Label htmlFor="hold-reason" className="font-semibold text-slate-800">Hold reason notes</Label>
              <Textarea
                id="hold-reason"
                rows={3}
                value={holdReason}
                onChange={(e) => setHoldReason(e.target.value)}
                autoFocus
              />
            </div>
          )}

          {targetStatus === "done" && (
            <>
              <div className={cn("grid gap-3", !isBulk && "sm:grid-cols-2")}>
                <div className="grid gap-1.5">
                  <Label htmlFor="done-delivery-date" className="font-semibold text-slate-800">Delivery date</Label>
                  <Input
                    id="done-delivery-date"
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="font-semibold text-slate-950"
                    required
                  />
                </div>
                {!isBulk && (
                  <div className="grid gap-1.5">
                    <Label htmlFor="done-gs-code" className="font-semibold text-slate-800">GS Code (optional)</Label>
                    <Input
                      id="done-gs-code"
                      value={gsCode}
                      onChange={(e) => setGsCode(e.target.value)}
                      className="font-mono font-semibold text-slate-950"
                    />
                  </div>
                )}
              </div>

              <ProfileChipPicker
                label="Delivered by"
                profiles={profiles}
                selected={deliveredBy}
                onChange={setDeliveredBy}
                onProfileAdded={onProfileAdded}
              />

              <div className="grid gap-1.5">
                <Label htmlFor="done-notes" className="font-semibold text-slate-800">Delivery notes (optional)</Label>
                <Textarea
                  id="done-notes"
                  rows={2}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                />
              </div>
            </>
          )}

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : null}
              {busy ? "Saving…" : isBulk ? "Continue" : "OK"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function BulkConfirmDialog({
  open,
  mode, // "delete" | "status"
  count,
  summaryText,
  busy = false,
  onCancel,
  onConfirm,
}) {
  const [step, setStep] = useState(1)

  useEffect(() => {
    if (open) setStep(1)
  }, [open])

  if (!open) return null
  const isDelete = mode === "delete"

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value && !busy) onCancel() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex items-center justify-between gap-2">
            <div className={cn("grid size-10 place-items-center rounded-full", isDelete ? "bg-rose-100 text-rose-700" : "bg-sky-100 text-primary")}>
              <AlertTriangle className="size-5" />
            </div>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", isDelete ? "bg-rose-100 text-rose-800" : "bg-sky-100 text-sky-800")}>
              Step {step} of 2
            </span>
          </div>
          <DialogTitle>
            {step === 1
              ? (isDelete ? `Move ${count} orders to Trash?` : `Update status for ${count} orders?`)
              : (isDelete ? `Confirm again: Move ${count} orders to Trash` : `Final confirmation for ${count} orders`)}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? summaryText
              : isDelete
                ? `Double check: all ${count} selected orders will leave the active worklist and move to Trash.`
                : `Double check: applying "${summaryText}" to all ${count} selected orders.`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          {step === 1 ? (
            <Button
              type="button"
              variant={isDelete ? "destructive" : "default"}
              disabled={busy}
              onClick={() => setStep(2)}
            >
              Continue to confirm
            </Button>
          ) : (
            <Button
              type="button"
              variant={isDelete ? "destructive" : "default"}
              disabled={busy}
              onClick={onConfirm}
            >
              {busy ? <LoaderCircle className="animate-spin" /> : null}
              {busy ? "Applying…" : isDelete ? `Yes, Move ${count} to Trash` : `Yes, Update ${count} Orders`}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
