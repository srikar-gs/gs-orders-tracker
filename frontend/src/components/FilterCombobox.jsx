import { useId, useState } from "react"
import { ChevronDown } from "lucide-react"
import { Input } from "@/components/ui/input"

export default function FilterCombobox({ label, placeholder, options, value, onChange }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const query = value.trim().toLowerCase()
  const matches = options.filter((name) => name.toLowerCase().includes(query))

  function select(name) {
    onChange(name, true)
    setOpen(false)
    setActive(-1)
  }

  function handleKey(event) {
    if (event.key === "Escape" && open) {
      event.stopPropagation()
      setOpen(false)
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      setOpen(true)
      setActive((index) => event.key === "ArrowDown"
        ? Math.min(index + 1, matches.length - 1)
        : Math.max(index - 1, 0))
    } else if (event.key === "Enter" && open && matches[active]) {
      event.preventDefault()
      select(matches[active])
    }
  }

  const activeId = open && matches[active] ? `${id}-${active}` : undefined

  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="relative">
        <Input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? `${id}-options` : undefined}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          className="pr-9"
          placeholder={placeholder}
          value={value}
          onFocus={() => { setOpen(true); setActive(-1) }}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKey}
          onChange={(event) => { onChange(event.target.value, false); setOpen(true); setActive(-1) }}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Browse ${label.toLowerCase()} options`}
          className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-r-lg text-muted-foreground hover:bg-sky-100"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            if (!open) document.getElementById(id)?.focus()
            setOpen(!open)
            setActive(-1)
          }}
        >
          <ChevronDown className="size-4" />
        </button>
        {open && (
          <ul id={`${id}-options`} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-lg border bg-white p-1 text-sm shadow-lg">
            {matches.map((name, index) => (
              <li
                key={name}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                ref={index === active ? (element) => element?.scrollIntoView({ block: "nearest" }) : undefined}
                className={`cursor-pointer break-words rounded-md px-3 py-2 hover:bg-sky-50 ${index === active ? "bg-sky-100 text-sky-900" : ""}`}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => select(name)}
              >{name}</li>
            ))}
            {!matches.length && <li role="presentation" className="px-3 py-2 text-muted-foreground">No saved matches</li>}
          </ul>
        )}
      </div>
    </div>
  )
}
