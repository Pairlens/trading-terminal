// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One alert: the sentence it is, how often it would have rung, and how it
 * reaches you.
 *
 * A new one waits for its button. One that is armed already changes as you
 * change it, but a number only once it is let go of: nobody should be told
 * about the 4 of a 46,000.
 */
import { Trash2, Workflow } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { AlertChannels } from './alert-channels'
import { AlertPicture, useMessage } from './alert-picture'
import { AlertSentence } from './alert-sentence'
import { RulePairs, SendTest } from './rule-pairs'
import { useAlertWords, useNewAlert } from './use-alert-words'
import type {
  SimpleAlertKind,
  SimpleAlertSpec,
} from '@pairlens/notification-engine/simple-alerts'
import type { NotificationRuleDSL } from '@pairlens/notification-engine/types'
import type { ReactNode } from 'react'
import type { AlertWords } from './use-alert-words'
import type { AlertDraft } from '@/lib/notifications/alert-draft'
import { RemoveDialog } from '@/components/builders/item-dialogs'
import {
  PAGE_COLUMN_FLUSH,
  PAGE_COLUMN_TITLE,
} from '@/components/chrome/page-chrome'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  draftOf,
  hasChannel,
  isComplete,
  specOf,
} from '@/lib/notifications/alert-draft'
import { sayAlert } from '@/lib/notifications/say-alert'
import { useNotificationStore } from '@/stores/notification-store'

// ── A new one ────────────────────────────────────────────────────────

export function NewAlertPage({
  kind,
  list,
  onCreated,
}: {
  kind: SimpleAlertKind
  list: ReactNode
  onCreated: (ruleId: string) => void
}) {
  const { t } = useTranslation()
  const alert = useNewAlert({}, kind, onCreated)
  return (
    <AlertFrame words={alert.words} onKeep={alert.keep} list={list}>
      <Note>
        {hasChannel(alert.words.draft)
          ? t('notifications.write.runsWhileOpen')
          : t('notifications.write.noChannel')}
      </Note>
      <Button
        size="lg"
        className="h-11 text-[14.5px]"
        disabled={!alert.ready}
        onClick={alert.create}
      >
        {t('notifications.simple.create')}
      </Button>
    </AlertFrame>
  )
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="px-0.5 text-[12.5px] leading-[1.45] text-pretty text-muted-foreground">
    {children}
  </p>
)

// ── One that is armed ────────────────────────────────────────────────

export function SavedAlertPage({
  rule,
  spec,
  list,
}: {
  rule: NotificationRuleDSL
  spec: SimpleAlertSpec
  list: ReactNode
}) {
  const { t } = useTranslation()
  const bindings = useNotificationStore((s) => s.bindings)
  const update = useNotificationStore((s) => s.updateSimpleAlert)
  const toggleRule = useNotificationStore((s) => s.toggleRule)
  const deleteRule = useNotificationStore((s) => s.deleteRule)
  const openInBuilder = useNotificationStore((s) => s.openInBuilder)
  const openRule = useNotificationStore((s) => s.openRule)
  const { defaultMarket } = useAvailableMarkets()
  const [asking, setAsking] = useState(false)

  const own = bindings.filter((binding) => binding.ruleId === rule.id)
  const first = own.at(0)
  const pair = first?.pair ?? ''
  const market = first?.market ?? defaultMarket
  const saved = useMemo(
    () => draftOf(spec, { pair, market }),
    [spec, pair, market],
  )
  /** Said, but not finished: a level for another coin comes from its price. */
  const [open, setOpen] = useState<AlertDraft | null>(null)
  const words = useAlertWords(open ?? saved)
  const { draft, trying, setTrial, replay, now } = words

  const save = (next: AlertDraft) => {
    setOpen(null)
    const on = { pair: next.pair, market: next.market }
    if (!first && on.pair) addFirst(rule.id, on)
    update(rule.id, specOf(next), on)
  }
  const keep = (next: AlertDraft | null) => {
    setTrial(null)
    if (!next) return
    // Without a channel it would not be an alert any more, so it stays armed
    // as it was until there is one again.
    if (isComplete(next)) save(next)
    else setOpen(next)
  }
  const done = open !== null && !trying && isComplete(draft)
  useEffect(() => {
    if (done) save(draft)
  })

  const last = replay.rings.at(-1)
  const armed = rule.enabled !== false
  return (
    <AlertFrame
      words={words}
      onKeep={keep}
      list={list}
      also={
        <RulePairs
          row
          ruleId={rule.id}
          bindings={own.slice(1)}
          label={t('notifications.write.alsoWatching')}
          className="border-t border-(--pane-rule) px-[22px] py-3"
        />
      }
    >
      <Note>
        {!hasChannel(draft)
          ? t('notifications.write.noChannel')
          : armed
            ? t('notifications.simple.runsWhileOpen')
            : t('notifications.write.isOff')}
      </Note>
      <div className="grid gap-1.5">
        {armed ? null : (
          <Button size="lg" onClick={() => toggleRule(rule.id)}>
            {t('notifications.write.turnOn')}
          </Button>
        )}
        <SendTest
          rule={rule}
          target={{
            pair: draft.pair,
            market: draft.market,
            last: last ? { payload: last.payload, at: last.at } : undefined,
            price: now || undefined,
          }}
        />
        <div className="flex flex-wrap gap-1">
          <Button
            variant="ghost"
            className="min-w-0 flex-1"
            onClick={() => {
              openInBuilder(rule.id)
              openRule(rule.id)
            }}
          >
            <Workflow />
            <span className="truncate">
              {t('notifications.simple.openInBuilder')}
            </span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('common.delete')}
            title={t('common.delete')}
            onClick={() => setAsking(true)}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      {asking ? (
        <RemoveDialog
          title={t('notifications.list.deleteTitle', {
            name: `${draft.pair}: ${sayAlert(t, spec)}`,
          })}
          description={t('notifications.list.deleteBody')}
          onRemove={() => deleteRule(rule.id)}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </AlertFrame>
  )
}

/** Its last pair was taken out, and the sentence names one again. */
function addFirst(ruleId: string, on: { pair: string; market: string }) {
  useNotificationStore.getState().addBinding(ruleId, on.pair, on.market)
}

// ── What both look like ──────────────────────────────────────────────

function AlertFrame({
  words,
  onKeep,
  list,
  also,
  children,
}: {
  words: AlertWords
  onKeep: (draft: AlertDraft | null) => void
  list: ReactNode
  /** Under the chart. */
  also?: ReactNode
  /** Under the channels. */
  children: ReactNode
}) {
  const { t } = useTranslation()
  const { draft, setTrial } = words
  const message = useMessage(words)
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2.5 overflow-y-auto [scrollbar-width:none]">
      <AlertSentence
        draft={draft}
        candles={words.replay.candles}
        onTry={setTrial}
        onKeep={onKeep}
        className="shrink-0"
        textClassName="py-[clamp(20px,2.2cqi,32px)] text-[clamp(28px,4.4cqi,64px)]"
      />
      <div className="grid min-h-[520px] flex-1 grid-cols-[220px_minmax(0,1fr)] gap-2.5 @min-[1080px]/flow:grid-cols-[260px_minmax(0,1fr)_316px] @min-[1900px]/flow:grid-cols-[300px_minmax(0,1fr)_380px]">
        <div className="contents [&>aside]:h-auto [&>aside]:max-h-full [&>aside]:min-h-0 @max-[1080px]/flow:[&>aside]:row-span-2">
          {list}
        </div>
        <section
          className={cn(
            PAGE_COLUMN_FLUSH,
            'h-auto min-h-[400px] @max-[1080px]/flow:min-h-[360px]',
          )}
        >
          <AlertPicture
            words={words}
            onKeep={onKeep}
            className="flex-1 px-[22px] pt-5 pb-4"
          />
          {also}
        </section>
        <section
          className={cn(
            PAGE_COLUMN_FLUSH,
            'h-auto gap-2.5 p-4 @min-[1080px]/flow:overflow-y-auto',
          )}
        >
          <h2 className={cn(PAGE_COLUMN_TITLE, 'px-0.5')}>
            {t('notifications.simple.deliverLabel')}
          </h2>
          <AlertChannels
            channels={draft.channels}
            message={message}
            onChange={(channels) => onKeep({ ...draft, channels })}
            className="@max-[1080px]/flow:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]"
          />
          <div className="mt-auto grid gap-2.5 pt-2">{children}</div>
        </section>
      </div>
    </div>
  )
}
