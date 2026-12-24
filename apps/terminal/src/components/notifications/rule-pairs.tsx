// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a rule watches. Pressing one shows what the rule would have done
 * there; its menu silences it or takes it out.
 */
import { BellOff, BellRing, MoreHorizontal, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import type {
  NotificationBinding,
  NotificationRuleDSL,
} from '@pairlens/notification-engine/types'
import type { TestTarget } from '@/lib/notifications/test-fire'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { PairWord } from '@/components/pair-picker/pair-word'
import { VenueWord } from '@/components/pair-picker/venue-word'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import { ABOUT, toast } from '@/lib/messages'
import { sendTestNotification } from '@/lib/notifications/test-fire'
import { useNotificationStore } from '@/stores/notification-store'

export function RulePairs({
  ruleId,
  bindings,
  shownId,
  onShow,
  label,
  row = false,
  className,
}: {
  ruleId: string
  /** The ones to list, which may leave out the one a sentence names. */
  bindings: ReadonlyArray<NotificationBinding>
  /** The one the replay is about. */
  shownId?: string
  onShow?: (id: string) => void
  label: string
  /** Side by side, where there is width for it and no height. */
  row?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const { markets, defaultMarket } = useAvailableMarkets()
  const watched = useNotificationStore((s) => s.bindings)
  const addBinding = useNotificationStore((s) => s.addBinding)
  const own = watched.filter((binding) => binding.ruleId === ruleId)
  const [picked, setPicked] = useState<string | null>(null)
  const market = picked ?? own.at(-1)?.market ?? defaultMarket
  const venueOf = (id: string) =>
    markets.find((one) => one.value === id)?.label ?? id

  const add = (pair: string) => {
    if (own.some((one) => one.pair === pair && one.market === market))
      toast.info(
        t('notifications.builder.sidebar.pairAlreadyBound'),
        ABOUT.notifications,
      )
    else {
      const id = addBinding(ruleId, pair, market)
      onShow?.(id)
    }
  }

  return (
    <div
      className={cn(
        'flex shrink-0 gap-1',
        row ? 'flex-wrap items-center' : 'flex-col',
        className,
      )}
    >
      <p
        className={cn(
          'text-[12.5px] font-medium text-muted-foreground',
          row ? 'mr-1.5' : 'px-2 pb-0.5',
        )}
      >
        {label}
      </p>
      {own.length === 0 ? (
        <p className="px-2 pb-1 text-[12.5px] leading-[1.4] text-pretty text-caution">
          {t('notifications.builder.sidebar.noBindings')}
        </p>
      ) : null}
      <div
        className={
          row
            ? 'contents'
            : 'flex max-h-[232px] flex-col gap-1 overflow-y-auto [scrollbar-width:none]'
        }
      >
        {bindings.map((binding) => (
          <Watched
            key={binding.id}
            binding={binding}
            venue={venueOf(binding.market)}
            shown={binding.id === shownId}
            onShow={onShow ? () => onShow(binding.id) : undefined}
            row={row}
          />
        ))}
      </div>
      <div className={cn('flex flex-wrap items-center gap-1', !row && 'pt-1')}>
        <PairWord
          market={market}
          venue={venueOf(market)}
          pair=""
          chip={
            <>
              <Plus className="size-3.5" strokeWidth={2.5} />
              {t('notifications.simple.addPair')}
            </>
          }
          onChange={add}
        />
        <VenueWord
          market={market}
          venues={markets}
          chip={venueOf(market)}
          onChange={setPicked}
        />
      </div>
    </div>
  )
}

function Watched({
  binding,
  venue,
  shown,
  onShow,
  row,
}: {
  binding: NotificationBinding
  venue: string
  shown: boolean
  onShow?: () => void
  row: boolean
}) {
  const { t } = useTranslation()
  const toggleBinding = useNotificationStore((s) => s.toggleBinding)
  const removeBinding = useNotificationStore((s) => s.removeBinding)
  const { name } = useInstrumentName(binding.pair, binding.market)
  const says = (
    <>
      <PairAvatar
        base={binding.pair.split('-')[0]}
        market={binding.market}
        size="sm"
        className="size-[22px] text-[9px]"
      />
      <span
        className={cn(
          'min-w-0 flex-1 truncate text-left text-[13px] font-semibold',
          !binding.enabled && 'opacity-55',
        )}
      >
        {name}{' '}
        <span className="font-medium text-muted-foreground">
          {binding.enabled ? venue : t('notifications.list.silenced')}
        </span>
      </span>
    </>
  )
  const box = 'flex h-9 min-w-0 flex-1 items-center gap-2 rounded-chip pl-2'
  return (
    <div
      className={cn(
        'flex min-w-0 items-center rounded-chip pr-1',
        row && 'bg-well',
        shown && 'bg-raised',
        onShow && !shown && 'hover:bg-well',
      )}
    >
      {onShow ? (
        <button
          type="button"
          aria-pressed={shown}
          onClick={onShow}
          className={cn(
            box,
            'cursor-pointer outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          {says}
        </button>
      ) : (
        <span className={box}>{says}</span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={t('flow.actionsFor', { name })}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => toggleBinding(binding.id)}>
            {binding.enabled ? (
              <BellOff className="size-3.5" />
            ) : (
              <BellRing className="size-3.5" />
            )}
            {binding.enabled
              ? t('notifications.list.silence')
              : t('notifications.list.unsilence')}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => removeBinding(binding.id)}
          >
            <X className="size-3.5" />
            {t('notifications.list.stopWatching')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/** Rings it once, for real, to find out whether it arrives. */
export function SendTest({
  rule,
  target,
  className,
}: {
  rule: NotificationRuleDSL
  target: TestTarget
  className?: string
}) {
  const { t } = useTranslation()
  const [testing, setTesting] = useState(false)
  const send = async () => {
    setTesting(true)
    try {
      const { ok, deliveries } = await sendTestNotification(rule, target)
      if (ok)
        toast.success(
          t('notifications.builder.sidebar.testSent'),
          ABOUT.notifications,
        )
      else
        toast.error(t('notifications.builder.sidebar.testFailed'), {
          description: deliveries.find((one) => !one.ok)?.error,
        })
    } finally {
      setTesting(false)
    }
  }
  return (
    <Button
      variant="secondary"
      size="lg"
      disabled={testing || rule.steps.length === 0}
      onClick={() => void send()}
      className={className}
    >
      {testing
        ? t('notifications.builder.sidebar.testing')
        : t('notifications.builder.sidebar.sendTest')}
    </Button>
  )
}
