import { Archive, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

export default function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = "Delete", busy, onConfirm }) {
  const archiving = confirmLabel === "Move to Trash"
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <div className={`mb-1 grid size-10 place-items-center rounded-full ${archiving ? "bg-amber-100 text-amber-800" : "bg-red-50 text-destructive"}`}>
            {archiving ? <Archive className="size-5" /> : <AlertTriangle className="size-5" />}
          </div>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant={archiving ? "default" : "destructive"} onClick={onConfirm} disabled={busy}>
            {busy ? (archiving ? "Moving…" : "Deleting…") : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
