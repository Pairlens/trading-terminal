// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The three pieces every positions-style pane draws the same way.
 *
 * The prediction and futures panes were byte-identical here — same column
 * header, same empty state, same per-venue error banner — and the pair that
 * comes after them would have made it three copies of a table style. What
 * differs between the panes is the DATA, not the frame, so the frame lives
 * here and the icon is a prop.
 */
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import type { LucideIcon } from 'lucide-react'
import { isMachineText } from '@/lib/messages/machine-text'

/**
 * A column header: plain words in the text face, right-aligned over numbers.
 *
 * No rule under it. The board draws exactly one line, between two stacked
 * panes, and a second one under every table's first row was what made a
 * column of panes read as a spreadsheet. The row is 24px, which leaves enough
 * air at this type size.
 */
export const PANE_COLUMN_HEADER =
  'font-sans text-[11.5px] font-normal text-muted-foreground'

/** The quiet line a pane ends on: a total, a caveat, a source. */
export const PANE_FOOTNOTE = 'text-xs text-muted-foreground'

/**
 * A table on a board: 30px rows of 12px figures under a 24px header, and no
 * lines. The rows are what a table is; a rule under each one is a second table
 * drawn on top of it. Sizes live here so a pane writes its cells and nothing
 * else.
 */
export const PANE_TABLE_BODY =
  'font-mono text-xs tabular-nums [&_tbody_tr]:h-[30px] [&_td]:py-0 [&_td]:align-middle'

/** The small button at the end of a row: "Close", "Cancel". */
export const PANE_ROW_BUTTON =
  'inline-flex h-[22px] cursor-pointer items-center justify-center rounded-[7px] bg-well px-2.5 font-sans text-xs font-medium text-foreground transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:opacity-50'

export function Th({
  children,
  align = 'left',
  className,
  title,
}: {
  children: React.ReactNode
  align?: 'left' | 'right'
  /** For the one thing a header sometimes needs: `whitespace-nowrap`. */
  className?: string
  title?: string
}) {
  return (
    <th
      title={title}
      className={cn(
        'h-6 pr-3 align-top last:pr-0',
        PANE_COLUMN_HEADER,
        align === 'right' ? 'text-right' : 'text-left',
        className,
      )}
    >
      {children}
    </th>
  )
}

/**
 * The same column-header voice for a pane whose rows are a grid, not a table.
 *
 * Takes the row's own grid classes so a pane keeps one definition of its
 * column geometry instead of two that drift.
 */
export function PaneColumnHeader({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('shrink-0 pb-1', PANE_COLUMN_HEADER, className)}>
      {children}
    </div>
  )
}

/** A pane's closing line, separated by air rather than by a rule. */
export function PaneFootnote({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-2 pt-1.5',
        PANE_FOOTNOTE,
        className,
      )}
    >
      {children}
    </div>
  )
}

/**
 * Nothing to show, with an optional way out of that state. It grows with the
 * panel: at one size, the same three lines fill a narrow column and get lost in
 * the middle of a wide one.
 */
/**
 * Whether what is inside is taller than the panel. Answered from the overflow
 * itself, because how much a sentence needs depends on the language, and kept
 * until the panel is tall enough again for what did not fit.
 */
function useTooLow(): [(el: HTMLElement | null) => void, boolean] {
  const [low, setLow] = useState(false)
  const observer = useRef<ResizeObserver | null>(null)
  // Outlives the element: the low version is another tree.
  const needed = useRef(0)
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    const measure = () => {
      const over = el.scrollHeight - el.clientHeight
      // It is centred, so as much sticks out above as below.
      if (over > 1) {
        needed.current = Math.max(needed.current, el.clientHeight + over * 2)
      }
      setLow(el.clientHeight < needed.current)
    }
    measure()
    observer.current = new ResizeObserver(measure)
    observer.current.observe(el)
  }, [])
  return [ref, low]
}

export function PaneEmpty({
  title,
  body,
  action,
  icon: Icon,
}: {
  title: string
  body?: string
  action?: React.ReactNode
  icon: LucideIcon
}) {
  const [ref, low] = useTooLow()

  // No height for the mark, the sentence and the button one above the other:
  // the mark goes, and the button stands beside the sentence.
  if (low) {
    return (
      <div
        className="flex h-full flex-wrap content-center items-center justify-center gap-x-6 gap-y-2.5 px-3"
        data-pane-empty=""
        ref={ref}
      >
        <div className="max-w-md min-w-0">
          <p className="font-display text-base leading-[1.1] font-semibold tracking-[-0.03em]">
            {title}
          </p>
          {body && (
            <p className="mt-1 text-[13px] leading-snug text-pretty text-muted-foreground">
              {body}
            </p>
          )}
        </div>
        {action}
      </div>
    )
  }

  return (
    <div
      className="flex h-full flex-col items-center justify-center px-6 text-center"
      data-pane-empty=""
      ref={ref}
    >
      <span
        aria-hidden
        className="mb-3 flex size-11 shrink-0 items-center justify-center rounded-[26%] bg-well text-quiet @min-[560px]/pane:mb-4 @min-[560px]/pane:size-14 @min-[860px]/pane:size-[72px]"
      >
        <Icon className="size-[46%]" strokeWidth={1.75} />
      </span>
      <p className="font-display text-base leading-[1.1] font-semibold tracking-[-0.03em] text-balance @min-[560px]/pane:text-[22px] @min-[860px]/pane:text-[30px]">
        {title}
      </p>
      {body && (
        <p className="mt-1.5 max-w-xs text-[13px] leading-snug text-pretty text-muted-foreground @min-[560px]/pane:max-w-sm @min-[560px]/pane:text-sm @min-[860px]/pane:text-[15px]">
          {body}
        </p>
      )}
      {action && <div className="mt-4 @min-[860px]/pane:mt-5">{action}</div>}
    </div>
  )
}

/**
 * What one venue said went wrong, above the rows that did arrive.
 *
 * Amber rather than destructive: the other accounts are fine, and a red banner
 * over a working pane reads as "your positions are gone".
 *
 * Our own refusals are sentences and are shown as they are. What a connector
 * throws when an exchange does not answer is a request line ("binanceusdm GET
 * https://…"), so that becomes a sentence, with the original on hover.
 */
export function PaneErrorBanner({
  venue,
  message,
}: {
  venue: string
  message: string
}) {
  const { t } = useTranslation()
  const machine = isMachineText(message)
  return (
    <p
      className="rounded-chip bg-well px-3 py-2 text-xs leading-relaxed text-muted-foreground"
      title={machine ? message : undefined}
    >
      <span className="font-semibold text-caution">{venue}</span>{' '}
      {machine ? t('common.venueSilent') : message}
    </p>
  )
}
