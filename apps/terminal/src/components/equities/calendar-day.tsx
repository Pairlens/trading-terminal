// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One day of a calendar: the number on the left, what happens on it beside it.
 *
 * Reports, listings and government releases are all read the same way, "which
 * day", so all three put the day where a wall calendar puts it. The number
 * stays in view while a long day scrolls past.
 */
import { cn } from '@pairlens/ui'

import { calendarParts } from '@/lib/equities/economic-schedule'

export function CalendarDay({
  date,
  locale,
  name,
  children,
  className,
}: {
  /** ISO 'YYYY-MM-DD'. A date, never an instant. */
  date: string
  locale: string
  /** 'Today' or 'Tomorrow', when it is one of them. The column is as wide as
   * the longest one, which is `Aujourd’hui`. */
  name?: string | null
  children: React.ReactNode
  className?: string
}) {
  const { day, month, weekday } = calendarParts(date, locale)
  return (
    <section
      className={cn(
        'grid grid-cols-[60px_minmax(0,1fr)] gap-x-2 border-t border-(--pane-rule) py-2.5 first:border-t-0 first:pt-1',
        className,
      )}
    >
      <h3
        className="sticky top-0 self-start pt-0.5"
        title={`${weekday} ${day} ${month}`}
      >
        <span className="block font-display text-[27px] leading-[0.95] font-semibold tracking-[-0.05em]">
          {day}
        </span>
        <span
          className={cn(
            'mt-1 block text-[11.5px] leading-none',
            name ? 'font-semibold' : 'text-muted-foreground',
          )}
        >
          {name ?? month}
        </span>
      </h3>
      <div className="min-w-0">{children}</div>
    </section>
  )
}
