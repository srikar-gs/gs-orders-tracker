import { cn } from "@/lib/utils"

// Big, tappable either/or choice. Used for UV yes/no, New/Adjustment and size units.
// Each option: { value, label, activeClassName? }
function Segmented({ value, onChange, options, label, compact = false, className }) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "grid auto-cols-fr grid-flow-col gap-1 rounded-md bg-muted",
        compact ? "p-0.5" : "p-1",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-w-0 whitespace-nowrap rounded-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              compact ? "h-7 px-1.5 text-xs" : "h-9 px-1.5 text-xs sm:text-sm",
              active
                ? option.activeClassName || "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export { Segmented }
