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
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { NotificationLogEntry } from '@/lib/notifications/notification-runtime'
import { formatRelativeTime } from '@/lib/format-time'
import { stepTypeLabelById } from '@/lib/registry-labels'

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
  const channel = (type: string) => stepTypeLabelById(t, 'notifications', type)
  // Not arriving is the one thing here worth a colour: from the user's side
  // it is the same as the market never having moved.
  const failures = entry.deliveries?.filter((one) => !one.ok) ?? []
  // "BTC-USDT ≥ 48,600" was named by us, and says what the title says.
  const named = !entry.pair || !entry.ruleName.startsWith(`${entry.pair} `)
  const Icon = entry.event === 'test' ? FlaskConical : BellRing
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 rounded-xl px-2.5 py-2 text-[12.5px] leading-[1.4] text-muted-foreground transition-colors hover:bg-well">
      <Icon
        className={cn(
          'mt-px size-4',
          unread ? 'text-(--section-notifications)' : 'opacity-70',
        )}
        strokeWidth={2.1}
      />
      <div className="min-w-0">
        <p
          className={cn(
            'text-[13px] font-semibold text-foreground',
            compact ? 'truncate' : 'text-pretty wrap-anywhere',
          )}
        >
          {entry.title}
        </p>
        <p className={compact ? 'truncate' : 'text-pretty wrap-anywhere'}>
          {entry.body}
        </p>
        <p>
          {[
            formatRelativeTime(entry.timestamp),
            ...(compact
              ? []
              : [
                  ...(named ? [entry.ruleName] : []),
                  ...entry.channels.map(channel),
                ]),
          ].join(', ')}
        </p>
        {failures.map((failure) => (
          <p
            key={failure.channel}
            title={failure.error}
            className="mt-1 w-fit rounded-md bg-down-wash px-1.5 text-down"
          >
            {t('notifications.builder.sidebar.channelFailed', {
              channel: channel(failure.channel),
            })}
          </p>
        ))}
      </div>
    </div>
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
