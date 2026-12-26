// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Search, X } from 'lucide-react'

/** The box in the top bar that narrows down the page under it. */
export function HeaderSearch({
  value,
  onChange,
  placeholder,
  clearLabel,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  clearLabel: string
}) {
  return (
    <div className="relative flex min-w-0 items-center">
      <Search
        aria-hidden
        className="pointer-events-none absolute left-[11px] size-[15px] text-muted-foreground"
      />
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !value) return
          event.stopPropagation()
          onChange('')
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 w-[240px] min-w-0 rounded-chip border-0 bg-card pr-8 pl-[34px] text-[13px] text-foreground shadow-none outline-hidden transition-colors placeholder:text-muted-foreground hover:bg-raised focus-visible:bg-raised focus-visible:ring-2 focus-visible:ring-ring"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={clearLabel}
          className="absolute right-1.5 cursor-pointer rounded-[6px] p-1 text-muted-foreground transition-colors outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
  )
}
