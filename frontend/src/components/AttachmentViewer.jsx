import { useEffect, useState } from "react"
import { ExternalLink, FileText, ImageOff, LoaderCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

// Local files get a temporary browser URL only while their preview is open.
// Saved images use the small stored thumbnail until the viewer requests the original.
export default function AttachmentViewer({ attachment, onClose }) {
  const [localObject, setLocalObject] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    if (!attachment?.file) return undefined
    const url = URL.createObjectURL(attachment.file)
    setLocalObject({ file: attachment.file, url })
    return () => URL.revokeObjectURL(url)
  }, [attachment])

  useEffect(() => {
    setLoading(true)
    setLoadError(false)
  }, [attachment])

  if (!attachment) return null
  const url = attachment.file ? (localObject?.file === attachment.file ? localObject.url : "") : attachment.url
  const type = attachment.file?.type || attachment.content_type || ""
  const name = attachment.file?.name || attachment.original_name || "Reference file"
  const isImage = type.startsWith("image/")
  const canEmbed = type === "application/pdf" || type === "text/plain"

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-3">{name}</DialogTitle>
          <DialogDescription>{isImage ? "Image preview" : canEmbed ? "Document preview" : "Open this file in a new tab to view it."}</DialogDescription>
        </DialogHeader>
        {isImage && (
          <div className="relative flex min-h-[45vh] items-center justify-center rounded-xl bg-slate-100 p-3">
            {loading && !loadError && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3" role="status"><LoaderCircle className="size-8 animate-spin text-primary" /><p className="text-sm font-medium text-slate-600">Loading image preview…</p></div>}
            {loadError && <div className="flex flex-col items-center gap-2 text-center text-sm text-slate-600" role="alert"><ImageOff className="size-9 text-muted-foreground" />This image could not be loaded. Try opening the original.</div>}
            {url && !loadError && <img src={url} alt={name} onLoad={() => setLoading(false)} onError={() => { setLoading(false); setLoadError(true) }} className={`max-h-[68vh] max-w-full rounded object-contain transition-opacity duration-200 ${loading ? "opacity-0" : "opacity-100"}`} />}
          </div>
        )}
        {url && canEmbed && (
          <div className="relative"><iframe title={`Preview of ${name}`} src={url} onLoad={() => setLoading(false)} onError={() => { setLoading(false); setLoadError(true) }} className="h-[min(68vh,700px)] w-full rounded-xl border bg-white" />{loading && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-slate-100" role="status"><LoaderCircle className="size-8 animate-spin text-primary" /><p className="text-sm font-medium text-slate-600">Loading document preview…</p></div>}{loadError && <div className="absolute inset-0 grid place-items-center rounded-xl bg-slate-100 p-5 text-center text-sm text-slate-600" role="alert">Preview unavailable. Try opening the original file.</div>}</div>
        )}
        {!isImage && !canEmbed && (
          <div className="flex flex-col items-center gap-3 rounded-xl border bg-muted/30 px-5 py-10 text-center">
            <FileText className="size-10 text-primary" />
            <p className="text-sm text-muted-foreground">A browser preview is unavailable for this file type.</p>
          </div>
        )}
        {url && <div className="flex justify-end"><Button variant="outline" size="sm" onClick={() => window.open(url, "_blank", "noopener,noreferrer")}><ExternalLink /> Open original</Button></div>}
      </DialogContent>
    </Dialog>
  )
}
