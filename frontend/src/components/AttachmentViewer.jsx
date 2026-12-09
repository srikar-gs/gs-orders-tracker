import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, ExternalLink, FileText, ImageOff, LoaderCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

// Local files get a temporary browser URL only while their preview is open.
// Saved images use the small stored thumbnail until the viewer requests the original.
export default function AttachmentViewer({ attachment, attachments = [], initialIndex = 0, onClose }) {
  const items = attachments.length > 0 ? attachments : attachment ? [attachment] : []
  const [index, setIndex] = useState(initialIndex)
  const [localObject, setLocalObject] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    setIndex(initialIndex)
  }, [initialIndex, attachments.length, attachment])

  const active = items[index] || items[0] || null

  useEffect(() => {
    if (!active?.file) return undefined
    const url = URL.createObjectURL(active.file)
    setLocalObject({ file: active.file, url })
    return () => URL.revokeObjectURL(url)
  }, [active])

  useEffect(() => {
    setLoading(true)
    setLoadError(false)
  }, [active])

  useEffect(() => {
    if (items.length <= 1) return undefined
    const onKey = (event) => {
      if (event.key === "ArrowLeft") setIndex((i) => (i - 1 + items.length) % items.length)
      else if (event.key === "ArrowRight") setIndex((i) => (i + 1) % items.length)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [items.length])

  if (!active) return null
  const url = active.file ? (localObject?.file === active.file ? localObject.url : "") : active.url
  const type = active.file?.type || active.content_type || ""
  const name = active.file?.name || active.original_name || "Reference file"
  const isImage = type.startsWith("image/")
  const canEmbed = type === "application/pdf" || type === "text/plain"

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <DialogTitle className="truncate">{name}</DialogTitle>
            {items.length > 1 && (
              <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                {index + 1} of {items.length} files
              </span>
            )}
          </div>
          <DialogDescription>
            {isImage ? "Image preview" : canEmbed ? "Document preview" : "Open this file in a new tab to view it."}
          </DialogDescription>
        </DialogHeader>

        {isImage && (
          <div className="relative flex min-h-[45vh] items-center justify-center rounded-xl bg-slate-100 p-3">
            {items.length > 1 && (
              <button
                type="button"
                aria-label="Previous attachment"
                onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)}
                className="absolute left-3 z-10 grid size-9 place-items-center rounded-full bg-white/90 text-slate-800 shadow hover:bg-white"
              >
                <ChevronLeft className="size-5" />
              </button>
            )}
            {loading && !loadError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3" role="status">
                <LoaderCircle className="size-8 animate-spin text-primary" />
                <p className="text-sm font-medium text-slate-600">Loading image preview…</p>
              </div>
            )}
            {loadError && (
              <div className="flex flex-col items-center gap-2 text-center text-sm text-slate-600" role="alert">
                <ImageOff className="size-9 text-muted-foreground" />
                This image could not be loaded. Try opening the original.
              </div>
            )}
            {url && !loadError && (
              <img
                src={url}
                alt={name}
                onLoad={() => setLoading(false)}
                onError={() => {
                  setLoading(false)
                  setLoadError(true)
                }}
                className={`max-h-[60vh] max-w-full rounded object-contain transition-opacity duration-200 ${loading ? "opacity-0" : "opacity-100"}`}
              />
            )}
            {items.length > 1 && (
              <button
                type="button"
                aria-label="Next attachment"
                onClick={() => setIndex((i) => (i + 1) % items.length)}
                className="absolute right-3 z-10 grid size-9 place-items-center rounded-full bg-white/90 text-slate-800 shadow hover:bg-white"
              >
                <ChevronRight className="size-5" />
              </button>
            )}
          </div>
        )}

        {url && canEmbed && (
          <div className="relative">
            <iframe
              title={`Preview of ${name}`}
              src={url}
              onLoad={() => setLoading(false)}
              onError={() => {
                setLoading(false)
                setLoadError(true)
              }}
              className="h-[min(60vh,41.25rem)] w-full rounded-xl border bg-white"
            />
            {loading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-slate-100" role="status">
                <LoaderCircle className="size-8 animate-spin text-primary" />
                <p className="text-sm font-medium text-slate-600">Loading document preview…</p>
              </div>
            )}
            {loadError && (
              <div className="absolute inset-0 grid place-items-center rounded-xl bg-slate-100 p-5 text-center text-sm text-slate-600" role="alert">
                Preview unavailable. Try opening the original file.
              </div>
            )}
          </div>
        )}

        {!isImage && !canEmbed && (
          <div className="flex flex-col items-center gap-3 rounded-xl border bg-muted/30 px-5 py-10 text-center">
            <FileText className="size-10 text-primary" />
            <p className="text-sm text-muted-foreground">A browser preview is unavailable for this file type.</p>
          </div>
        )}

        {items.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto border-t pt-3">
            {items.map((item, i) => {
              const itemType = item.file?.type || item.content_type || ""
              const itemName = item.file?.name || item.original_name || `File ${i + 1}`
              const itemIsImg = itemType.startsWith("image/")
              return (
                <button
                  key={item.id ?? `${itemName}-${i}`}
                  type="button"
                  onClick={() => setIndex(i)}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition-colors",
                    i === index ? "border-primary bg-sky-50 font-semibold text-primary" : "hover:bg-slate-50",
                  )}
                >
                  {itemIsImg && item.thumbnail_url ? (
                    <img src={item.thumbnail_url} alt="" className="size-8 rounded object-cover" />
                  ) : (
                    <span className="grid size-8 place-items-center rounded bg-slate-100 text-primary">
                      <FileText className="size-4" />
                    </span>
                  )}
                  <span className="max-w-36 truncate">{itemName}</span>
                </button>
              )
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          {items.length > 1 && !isImage ? (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)}>
                <ChevronLeft /> Previous
              </Button>
              <Button variant="outline" size="sm" onClick={() => setIndex((i) => (i + 1) % items.length)}>
                Next <ChevronRight />
              </Button>
            </div>
          ) : (
            <span />
          )}
          {url && (
            <Button variant="outline" size="sm" onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
              <ExternalLink /> Open original
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
