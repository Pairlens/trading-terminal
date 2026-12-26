// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '@pairlens/ui'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** One line about a desk, with its icon: what it opens on, what it needs. */
export function DeskFact({
  icon: Icon,
  title,
  note,
  caution,
  children,
}: {
  icon: LucideIcon
  title: string
  note?: string
  /** Something to know before going on. */
  caution?: boolean
  children?: ReactNode
}) {
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)] gap-3.5 border-t border-(--pane-rule) py-3 text-sm leading-[1.35] first:border-0">
      <Icon
        aria-hidden
        className={cn(
          'size-5',
          caution ? 'text-caution' : 'text-muted-foreground',
        )}
      />
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {note ? (
          <p className="text-[13px] text-pretty text-muted-foreground">
            {note}
          </p>
        ) : null}
        {children}
      </div>
    </div>
  )
}
