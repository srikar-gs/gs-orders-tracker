import { cn } from "@/lib/utils"

function Card({ className, ...props }) {
  return <div data-slot="card" className={cn("flex flex-col gap-4 rounded-xl border bg-card py-5 text-card-foreground shadow-sm", className)} {...props} />
}

function CardHeader({ className, ...props }) {
  return <div data-slot="card-header" className={cn("grid gap-1 px-5", className)} {...props} />
}

function CardTitle({ className, ...props }) {
  return <h2 data-slot="card-title" className={cn("text-lg leading-none font-semibold", className)} {...props} />
}

function CardDescription({ className, ...props }) {
  return <p data-slot="card-description" className={cn("text-sm text-muted-foreground", className)} {...props} />
}

function CardContent({ className, ...props }) {
  return <div data-slot="card-content" className={cn("px-5", className)} {...props} />
}

export { Card, CardHeader, CardTitle, CardDescription, CardContent }
