import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { ArrowLeft, ArrowRight, ClipboardPenLine, Download, ListChecks, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"

const STEPS = [
  {
    target: "new-order",
    icon: ClipboardPenLine,
    title: "Add a new order here",
    body: "Enter the customer, product, quantity, dates, and any notes. Choose Adjustment when work changes after the original order.",
    placement: "right",
  },
  {
    target: "orders-list",
    icon: ListChecks,
    title: "Track work in this list",
    body: "Open orders appear here. Mark them done when ready, or use the edit and delete controls at the end of each row.",
    placement: "left",
  },
  {
    target: "filters-and-search",
    icon: Search,
    title: "Search, filter, and sort",
    body: "Search across orders, open Filters for specific fields, or select any table heading to change the order of the list.",
    placement: "bottom",
  },
  {
    target: "top-actions",
    icon: Download,
    title: "Export or switch profiles",
    body: "Download the current order list as Excel, or switch profile when someone else needs to use the tracker.",
    placement: "bottom",
  },
]

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function popoverStyle(rect, placement) {
  if (!rect) return { left: "50%", top: "50%", transform: "translate(-50%, -50%)" }

  const gap = 18
  const width = Math.min(360, window.innerWidth - 32)
  let left = rect.left
  let top = rect.bottom + gap

  if (placement === "right") {
    left = rect.right + gap
    top = rect.top
  } else if (placement === "left") {
    left = rect.left - width - gap
    top = rect.top
  }

  return {
    left: clamp(left, 16, window.innerWidth - width - 16),
    top: clamp(top, 16, window.innerHeight - 250),
    width,
  }
}

export default function WalkthroughDialog({ open, onOpenChange, onFinish }) {
  const [stepIndex, setStepIndex] = useState(0)
  const [rect, setRect] = useState(null)
  const step = STEPS[stepIndex]

  useEffect(() => {
    if (open) setStepIndex(0)
  }, [open])

  useEffect(() => {
    if (!open) return undefined

    const update = () => {
      const target = document.querySelector(`[data-tour="${step.target}"]`)
      if (!target) return
      const next = target.getBoundingClientRect()
      setRect({ left: next.left, top: next.top, right: next.right, bottom: next.bottom, width: next.width, height: next.height })
    }

    update()
    window.addEventListener("resize", update)
    window.addEventListener("scroll", update, true)
    return () => {
      window.removeEventListener("resize", update)
      window.removeEventListener("scroll", update, true)
    }
  }, [open, step.target])

  if (!open) return null

  const Icon = step.icon
  const isLast = stepIndex === STEPS.length - 1
  const finish = () => onFinish()

  return createPortal(
    <>
      <div aria-hidden="true" className="fixed inset-0 z-[59]" />
      {rect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[60] rounded-xl border-2 border-primary"
          style={{
            left: rect.left - 6,
            top: rect.top - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            boxShadow: "0 0 0 9999px rgb(15 23 42 / 0.58)",
          }}
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 z-[60] bg-slate-950/60" />
      )}
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Walkthrough: step ${stepIndex + 1} of ${STEPS.length}`}
        className="fixed z-[61] rounded-xl border bg-card p-5 text-card-foreground shadow-2xl"
        style={popoverStyle(rect, step.placement)}
      >
        <button
          type="button"
          onClick={finish}
          className="absolute top-3 right-3 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Skip walkthrough"
        >
          <X className="size-4" />
        </button>
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wide text-primary uppercase">
          <span className="grid size-8 place-items-center rounded-full bg-primary/10"><Icon className="size-4" /></span>
          Step {stepIndex + 1} of {STEPS.length}
        </div>
        <h2 className="pr-6 text-lg font-semibold">{step.title}</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.body}</p>
        <div className="mt-5 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={finish}>Skip walkthrough</Button>
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <Button variant="outline" size="sm" onClick={() => setStepIndex((index) => index - 1)}>
                <ArrowLeft /> Back
              </Button>
            )}
            <Button size="sm" onClick={isLast ? finish : () => setStepIndex((index) => index + 1)}>
              {isLast ? "Got it" : <>Next <ArrowRight /></>}
            </Button>
          </div>
        </div>
      </section>
    </>,
    document.body,
  )
}
