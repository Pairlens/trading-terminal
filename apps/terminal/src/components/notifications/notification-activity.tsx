// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What already rang, drawn the same way everywhere it is shown: the bell over
 * the chart, the full history behind it, and the Notifications page.
 *
 * A row is the whole story of one of them: which alert, what it said, where it
 * was sent, and whether any of that did not arrive.
 */
import { BellRing, FlaskConical } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { NotificationLogEntry } from '@/lib/notifications/notification-runtime'
import { formatRelativeTime } from '@/lib/format-time'
import { stepTypeLabelById } from '@/lib/registry-labels'

/** The alert's own name, unless it was given above already. */
export function nameOf({ ruleName, title, body, pair }: NotificationLogEntry) {
  // "BTC-USDT ≥ 48,600" was named by us, and says what the title says. A
  // report is named after its title.
  const told =
    ruleName === title ||
    ruleName === body ||
    (pair !== undefined && ruleName.startsWith(`${pair} `))
  return told ? null : ruleName
}

/** Whether a text is cut short, for as long as it is on screen. */
function useCut(): [ref: (el: HTMLElement | null) => void, cut: boolean] {
  const [cut, setCut] = useState(false)
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1)
    measure()
    observer.current = new ResizeObserver(measure)
    observer.current.observe(el)
  }, [])
  return [ref, cut]
}

export function NotificationActivityRow({
  entry,
  compact = false,
  unread = false,
}: {
  entry: NotificationLogEntry
  /** Without where it went: the bell has about 300px to work with. */
  compact?: boolean
  unread?: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [title, titleCut] = useCut()
  const [body, bodyCut] = useCut()
  const channel = (type: string) => stepTypeLabelById(t, 'notifications', type)
  // Not arriving is the one thing here worth a colour: from the user's side
  // it is the same as the market never having moved.
  const failures = entry.deliveries?.filter((one) => !one.ok) ?? []
  const name = nameOf(entry)
  const Icon = entry.event === 'test' ? FlaskConical : BellRing
  // The title of a report can be a question of forty words. A row is a line in
  // a list, so it keeps to a few, and one press shows the rest.
  const more = !compact && (open || titleCut || bodyCut)
  const Row = more ? 'button' : 'div'
  return (
    <Row
      {...(more
        ? {
            type: 'button' as const,
            'aria-expanded': open,
            onClick: () => setOpen((was) => !was),
          }
        : {})}
      className={cn(
        'grid w-full grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] leading-[1.4] text-muted-foreground transition-colors hover:bg-well',
        more &&
          'cursor-pointer outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
      )}
    >
      <Icon
        className={cn(
          'mt-px size-4',
          unread ? 'text-(--section-notifications)' : 'opacity-70',
        )}
        strokeWidth={2.1}
      />
      <span className="block min-w-0">
        <span
          ref={title}
          className={cn(
            'text-[13px] font-semibold text-foreground',
            compact
              ? 'block truncate'
              : cn(
                  'text-pretty wrap-anywhere',
                  open ? 'block' : 'line-clamp-2',
                ),
          )}
        >
          {entry.title}
        </span>
        <span
          ref={body}
          className={
            compact
              ? 'block truncate'
              : cn('text-pretty wrap-anywhere', open ? 'block' : 'line-clamp-3')
          }
        >
          {entry.body}
        </span>
        <span className={cn('wrap-anywhere', open ? 'block' : 'line-clamp-2')}>
          {[
            formatRelativeTime(entry.timestamp),
            ...(compact
              ? []
              : [...(name ? [name] : []), ...entry.channels.map(channel)]),
          ].join(', ')}
        </span>
        {failures.map((failure) => (
          <span
            key={failure.channel}
            title={failure.error}
            className="mt-1 block w-fit rounded-md bg-down-wash px-1.5 text-down"
          >
            {t('notifications.builder.sidebar.channelFailed', {
              channel: channel(failure.channel),
            })}
          </span>
        ))}
      </span>
    </Row>
  )
}

export function NotificationActivityList({
  entries,
  compact = false,
  unreadSince,
  emptyLabel,
  className,
}: {
  entries: Array<NotificationLogEntry>
  compact?: boolean
  /** Entries newer than this are marked as not seen yet. */
  unreadSince?: number
  emptyLabel: string
  className?: string
}) {
  return (
    <div className={className}>
      {entries.length === 0 ? (
        <p className="px-2.5 py-2 text-[13px] text-pretty text-muted-foreground">
          {emptyLabel}
        </p>
      ) : null}
      {entries.map((entry) => (
        <NotificationActivityRow
          key={entry.id}
          entry={entry}
          compact={compact}
          unread={unreadSince !== undefined && entry.timestamp > unreadSince}
        />
      ))}
    </div>
  )
}
