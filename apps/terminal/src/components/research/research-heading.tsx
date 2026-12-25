// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** A section's name in a research report, set like a heading in an answer. */
export function ResearchHeading({
  id,
  icon: Icon,
  children,
  after,
}: {
  id: string
  icon?: LucideIcon
  children: ReactNode
  /** The section's one-word verdict, beside its name. */
  after?: ReactNode
}) {
  return (
    <div className="mb-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <h3
        id={id}
        className="flex scroll-mt-4 items-center gap-2 font-display text-[19px] leading-tight font-semibold tracking-[-0.03em]"
      >
        {Icon ? (
          <Icon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
            strokeWidth={2.25}
          />
        ) : null}
        {children}
      </h3>
      {after}
    </div>
  )
}
