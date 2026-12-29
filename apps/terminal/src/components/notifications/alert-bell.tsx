// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The bell over the chart: what is armed on this pair, and what has fired.
 *
 * Alerts you set and alerts that rang are the same question asked in two
 * tenses, so they live behind the same bell: Armed lists what is watching this
 * pair, Activity what it caught, and "See all" opens the full history.
 *
 * It is about this pair throughout. The switch on a row silences the alert
 * HERE, not everywhere: one that watches three exchanges should not go dark on
 * all of them because it was silenced on one.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Bell, ChevronRight, Plus, Settings2, Workflow } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'
import { Switch } from '@pairlens/ui/components/ui/switch'

import {
  isSimpleAlert,
  readLineAlert,
  readSimpleAlert,
} from '@pairlens/notification-engine/simple-alerts'

import { NewAlertDialog } from './new-alert-dialog'
import { NotificationActivityList } from './notification-activity'
import { NotificationHistorySheet } from './notification-history-sheet'
import type { NotificationRuleDSL } from '@pairlens/notification-engine/types'

import type { CSSProperties } from 'react'
import {
  selectUnreadCount,
  useNotificationLogStore,
} from '@/stores/notification-log-store'
import { HEADER_ICON } from '@/components/chrome/header-chrome'
import { useNotificationStore } from '@/stores/notification-store'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { ruleTitle } from '@/lib/notifications/say-alert'

/** Recent firings shown inline. Enough to answer "did I miss something?". */
const INLINE_ACTIVITY = 5

type AlertBellProps = {
  pairKey: string
  market: string
}

export function AlertBell({ pairKey, market }: AlertBellProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const rules = useNotificationStore((s) => s.rules)
  const bindings = useNotificationStore((s) => s.bindings)
  const addBinding = useNotificationStore((s) => s.addBinding)
  const toggleBinding = useNotificationStore((s) => s.toggleBinding)

  const entries = useNotificationLogStore((s) => s.entries)
  const loadLog = useNotificationLogStore((s) => s.load)
  const markSeen = useNotificationLogStore((s) => s.markSeen)
  const unread = useNotificationLogStore(selectUnreadCount)

  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'armed' | 'activity'>('armed')
  const [alertOpen, setAlertOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  useEffect(() => {
    loadLog()
  }, [loadLog])

  // Opening on unread lands on what is new; otherwise on what is watching.
  // `unread` is read through a ref so it is sampled once per open: switching
  // tabs under the user because an alert fired mid-session would be worse
  // than the badge they can already see.
  const unreadRef = useRef(unread)
  unreadRef.current = unread
  useEffect(() => {
    if (open) setTab(unreadRef.current > 0 ? 'activity' : 'armed')
  }, [open])

  useEffect(() => {
    if (open && tab === 'activity') markSeen()
  }, [open, tab, entries, markSeen])

  const { armed, available } = useMemo(() => {
    const here = new Map(
      bindings
        .filter((b) => b.pair === pairKey && (!b.market || b.market === market))
        .map((b) => [b.ruleId, b]),
    )
    return {
      armed: rules
        .filter((rule) => here.has(rule.id))
        .map((rule) => ({ rule, binding: here.get(rule.id)! })),
      available: rules.filter((rule) => {
        if (here.has(rule.id)) return false
        // A level is about one coin: 58 says nothing about another. It can
        // still be watched on a second exchange. So can a line.
        const isAboutOne =
          readSimpleAlert(rule)?.kind === 'price-level' ||
          readLineAlert(rule) !== null
        return (
          !isAboutOne ||
          bindings.some((b) => b.ruleId === rule.id && b.pair === pairKey)
        )
      }),
    }
  }, [rules, bindings, pairKey, market])

  const go = (search: { alert?: string }) => {
    setOpen(false)
    void navigate({ to: '/notifications', search })
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <button
              type="button"
              className={cn(HEADER_ICON, 'relative')}
              aria-label={t('terminal.createAlert')}
              title={t('terminal.createAlert')}
            />
          }
        >
          {/* Filled while something watches this pair. */}
          <Bell
            className={cn(
              'size-4',
              armed.length > 0 && 'fill-current text-foreground',
            )}
          />
          {unread > 0 ? (
            <span
              className="absolute top-1 right-1 size-[9px] rounded-[3px] bg-(--section-notifications) ring-2 ring-background"
              aria-label={t('notifications.bell.unread', { count: unread })}
            />
          ) : null}
        </PopoverTrigger>

        <PopoverContent
          align="start"
          style={
            { '--section': 'var(--section-notifications)' } as CSSProperties
          }
          className="w-[336px] gap-0 rounded-[18px] p-2.5"
        >
          <div className="flex items-center gap-[3px]">
            {(['armed', 'activity'] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                className={cn(PICK, 'px-[11px]', tab === id && PICK_ON)}
                onClick={() => setTab(id)}
              >
                {id === 'armed'
                  ? t('notifications.bell.tabArmed')
                  : t('notifications.bell.tabActivity')}
                {id === 'activity' && unread > 0 ? (
                  <span className="ml-1.5 rounded-md bg-(--section) px-1.5 text-xs font-semibold text-ink tabular-nums">
                    {unread}
                  </span>
                ) : null}
              </button>
            ))}
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto"
              aria-label={t('notifications.bell.manage')}
              title={t('notifications.bell.manage')}
              onClick={() => go({})}
            >
              <Settings2 />
            </Button>
          </div>

          <div className="mt-2 max-h-[340px] overflow-y-auto [scrollbar-width:none]">
            {tab === 'armed' ? (
              <Armed
                pairKey={pairKey}
                armed={armed}
                available={available}
                onToggleBinding={toggleBinding}
                onAttach={(ruleId) => addBinding(ruleId, pairKey, market)}
                onOpenRule={(id) => go({ alert: id })}
              />
            ) : (
              <>
                <NotificationActivityList
                  entries={entries.slice(0, INLINE_ACTIVITY)}
                  compact
                  emptyLabel={t('notifications.bell.noActivityYet')}
                />
                {entries.length > 0 ? (
                  <Button
                    variant="ghost"
                    className="mt-1 w-full justify-between"
                    onClick={() => {
                      setOpen(false)
                      setHistoryOpen(true)
                    }}
                  >
                    {t('notifications.bell.seeAll', { count: entries.length })}
                    <ChevronRight />
                  </Button>
                ) : null}
              </>
            )}
          </div>

          <Button
            size="lg"
            className="mt-2.5 w-full"
            onClick={() => {
              setOpen(false)
              setAlertOpen(true)
            }}
          >
            <Plus />
            {t('notifications.simple.newTitle')}
          </Button>
        </PopoverContent>
      </Popover>

      <NewAlertDialog
        open={alertOpen}
        onOpenChange={setAlertOpen}
        defaultPair={pairKey}
        defaultMarket={market}
      />
      <NotificationHistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
      />
    </>
  )
}

// ── What watches this pair ───────────────────────────────────────────

function useSays() {
  const { t } = useTranslation()
  const bindings = useNotificationStore((s) => s.bindings)
  return (rule: NotificationRuleDSL) => ({
    icon: isSimpleAlert(rule) || readLineAlert(rule) ? Bell : Workflow,
    text: ruleTitle(
      t,
      rule,
      bindings.filter((b) => b.ruleId === rule.id).map((b) => b.pair),
    ).text,
  })
}

function Armed({
  pairKey,
  armed,
  available,
  onToggleBinding,
  onAttach,
  onOpenRule,
}: {
  pairKey: string
  armed: Array<{
    rule: NotificationRuleDSL
    binding: { id: string; enabled: boolean }
  }>
  available: Array<NotificationRuleDSL>
  onToggleBinding: (bindingId: string) => void
  onAttach: (ruleId: string) => void
  onOpenRule: (ruleId: string) => void
}) {
  const { t } = useTranslation()
  const says = useSays()
  const title = 'px-2.5 pb-1 text-[12.5px] font-medium text-muted-foreground'
  return (
    <>
      <p className={title}>
        {t('notifications.bell.onPair', { pair: pairKey })}
      </p>
      {armed.length === 0 ? (
        <p className="px-2.5 pb-1 text-[13px] text-pretty">
          {t('notifications.bell.nothingArmed')}
        </p>
      ) : null}
      {armed.map(({ rule, binding }) => {
        const { icon: Icon, text } = says(rule)
        // An alert that is off everywhere cannot ring here, whatever this
        // pair's own switch says.
        const on = rule.enabled !== false && binding.enabled
        return (
          <div
            key={rule.id}
            className="flex min-h-10 items-center gap-2.5 rounded-xl pr-2.5 pl-2.5 transition-colors hover:bg-well"
          >
            <button
              type="button"
              className={cn(
                'flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md py-2 text-left text-[13px] leading-[1.3] font-semibold wrap-anywhere outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                !on && 'opacity-55',
              )}
              onClick={() => onOpenRule(rule.id)}
            >
              <Icon className="size-4 shrink-0 text-(--section)" />
              {text}
            </button>
            <Switch
              className="data-checked:bg-(--section)"
              aria-label={t('notifications.list.onOff', { name: text })}
              checked={on}
              disabled={rule.enabled === false}
              onCheckedChange={() => onToggleBinding(binding.id)}
            />
          </div>
        )
      })}

      {available.length > 0 ? (
        <>
          <p className={cn(title, 'pt-3')}>
            {t('notifications.bell.alsoWatch')}
          </p>
          {available.map((rule) => {
            const { icon: Icon, text } = says(rule)
            return (
              <button
                key={rule.id}
                type="button"
                className="flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[13px] leading-[1.3] text-muted-foreground outline-hidden transition-colors hover:bg-well hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onAttach(rule.id)}
              >
                <Icon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 wrap-anywhere">{text}</span>
                <Plus className="size-4 shrink-0" />
              </button>
            )
          })}
        </>
      ) : null}
    </>
  )
}
