// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything about a bot that can be changed, always on screen beside its
 * record: guards and sizing are the answer to the trades next to them.
 */
import { Link } from '@tanstack/react-router'
import { ArrowRight, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { checkGuards } from '@pairlens/bot-engine/guards'

import { mergeBotParams, requestBotToggle } from './bot-display'
import { GuardBars, SizingBar } from './guard-bars'
import type { GuardKey } from './guard-bars'
import type { BotDefinition } from '@pairlens/bot-engine/types'
import type { ReactNode } from 'react'
import type { BotRunState } from '@/stores/bot-runs-store'
import type { IndicatorScript } from '@/stores/indicator-scripts-store'
import { ParamTiles } from '@/components/indicators/param-tiles'
import { quoteOf } from '@/lib/bots/quote-money'
import { useBotsStore } from '@/stores/bots-store'

const utcDay = (ts: number) => Math.floor(ts / 86_400_000)

/** Which of the user's own limits ended the bot, if one did. */
export function stoppedBy(
  bot: Pick<BotDefinition, 'guards'>,
  run: Pick<BotRunState, 'status' | 'guards'>,
): Extract<GuardKey, 'maxDailyLossPercent' | 'maxConsecutiveLosses'> | null {
  if (run.status !== 'halted') return null
  const verdict = checkGuards(run.guards, bot.guards, {
    intendedNotional: 0,
    barIndex: Number.MAX_SAFE_INTEGER,
    equity: 0,
  })
  if (verdict.allowed || !verdict.halts) return null
  return verdict.code === 'daily-loss'
    ? 'maxDailyLossPercent'
    : 'maxConsecutiveLosses'
}

/** How much of each limit is gone, in the units of its bar. */
export function guardsUsed(
  run: Pick<
    BotRunState,
    'status' | 'guards' | 'position' | 'lastPrice' | 'lastBarTs'
  >,
  now: number,
): Partial<Record<GuardKey, number>> {
  const { guards, position } = run
  // The day's counters are only wound back on the first candle of a new day.
  // A bot that is off never sees that candle, so yesterday's count is not
  // today's. One a guard stopped keeps the count that stopped it.
  const today =
    run.status === 'halted' ||
    (run.lastBarTs !== null && utcDay(run.lastBarTs) === utcDay(now))
  const lost =
    today && guards.dayStartEquity > 0
      ? Math.max(0, -guards.realizedToday / guards.dayStartEquity) * 100
      : 0
  return {
    maxDailyLossPercent: Math.round(lost * 10) / 10,
    maxTradesPerDay: today ? guards.tradesToday : 0,
    maxConsecutiveLosses: guards.consecutiveLosses,
    maxPositionQuote: position
      ? position.quantity * (run.lastPrice ?? position.entryPrice)
      : 0,
  }
}

function Title({ children }: { children: ReactNode }) {
  return (
    <h2 className="mt-6 font-display text-[19px] leading-none font-semibold tracking-[-0.04em] text-balance first:mt-0">
      {children}
    </h2>
  )
}

export function BotSettings({
  bot,
  run,
  script,
  scriptMissing,
  venueLabel,
  onRequestArm,
  onDelete,
}: {
  bot: BotDefinition
  run: BotRunState
  script: IndicatorScript | undefined
  scriptMissing: boolean
  venueLabel: string
  onRequestArm: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const updateBot = useBotsStore((s) => s.updateBot)
  const setEnabled = useBotsStore((s) => s.setEnabled)
  const params = useMemo(
    () => (script?.meta ? mergeBotParams(script.meta, bot.params) : null),
    [script?.meta, bot.params],
  )
  const [name, setName] = useState<string | null>(null)
  const live = bot.mode === 'live'

  // Demoting to paper stops the bot: a position opened with real money is not
  // something a simulated runtime should inherit mid-flight.
  const backToPaper = () => {
    setEnabled(bot.id, false)
    updateBot(bot.id, { mode: 'paper', needsRearm: undefined })
  }
  const turnOn = () =>
    requestBotToggle({ ...bot, scriptMissing }, true, {
      setEnabled,
      requestArm: onRequestArm,
    })
  const ended =
    !bot.enabled &&
    !scriptMissing &&
    (run.status === 'halted' || run.status === 'error')

  const wide = 'h-11 w-full justify-between rounded-xl px-4 text-[15px]'
  return (
    <>
      <Title>{t('botsPage.liveTrading')}</Title>
      <p className="mt-[7px] mb-3 text-[13px] leading-[1.4] text-pretty text-muted-foreground">
        {t('botsPage.liveTradingHint')}
      </p>
      <div className="grid gap-1.5">
        {bot.needsRearm ? (
          <Button
            variant="solid"
            className={wide}
            disabled={scriptMissing}
            onClick={onRequestArm}
          >
            {t('botsPage.rearm')}
            <ArrowRight className="size-4" strokeWidth={2.25} />
          </Button>
        ) : ended ? (
          <Button variant="solid" className={wide} onClick={turnOn}>
            {t('botsPage.page.turnOnAgain')}
            <ArrowRight className="size-4" strokeWidth={2.25} />
          </Button>
        ) : null}
        {live ? (
          <button
            type="button"
            onClick={backToPaper}
            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl bg-up-fill px-4 py-2 text-left text-[15px] leading-tight font-semibold text-money-ink outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            {t('botsPage.page.onVenueReal', { venue: venueLabel })}
            <span className="shrink-0 font-medium opacity-75">
              {t('botsPage.page.turnOff')}
            </span>
          </button>
        ) : (
          <Button
            variant="secondary"
            className={wide}
            // Promoting a bot with no strategy would open the arming dialog
            // for a deployment that cannot place a single order. The way back
            // to paper stays open: it is the safe direction.
            disabled={scriptMissing}
            onClick={onRequestArm}
          >
            {t('botsPage.armConfirm')}
            <ArrowRight className="size-4" strokeWidth={2.25} />
          </Button>
        )}
      </div>

      {script ? (
        <>
          <Title>{script.name}</Title>
          {params && script.meta && script.meta.inputs.length > 0 ? (
            <ParamTiles
              className="mt-2.5"
              meta={script.meta}
              params={params}
              onChange={(next) => updateBot(bot.id, { params: next })}
            />
          ) : null}
          <Link
            to="/indicators"
            search={{ script: script.id }}
            title={t('botsPage.editStrategyHint', { name: script.name })}
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-pick text-[13px] font-semibold outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('botsPage.write.openScript')}
            <ArrowRight className="size-3.5" strokeWidth={2.25} />
          </Link>
        </>
      ) : null}

      <Title>{t('botsPage.stepSizing')}</Title>
      <div className="mt-2.5">
        <SizingBar
          sizing={bot.sizing}
          pair={bot.pair}
          onChange={(sizing) => updateBot(bot.id, { sizing })}
        />
      </div>

      <Title>{t('botsPage.stepGuards')}</Title>
      <p className="mt-[7px] mb-3.5 text-[13px] leading-[1.4] text-pretty text-muted-foreground">
        {t('botsPage.guards.how')}
      </p>
      <GuardBars
        guards={bot.guards}
        quote={quoteOf(bot.pair)}
        used={guardsUsed(run, Date.now())}
        stopped={stoppedBy(bot, run)}
        onChange={(guards) => updateBot(bot.id, { guards })}
      />

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-2 border-t border-(--pane-rule) pt-4">
        <label className="flex h-11 cursor-text items-center gap-2.5 rounded-xl bg-raised px-3.5 has-focus-visible:ring-2 has-focus-visible:ring-foreground">
          <span className="text-[13px] text-muted-foreground">
            {t('common.name')}
          </span>
          <input
            aria-label={t('botsPage.namePlaceholder')}
            autoComplete="off"
            value={name ?? bot.name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              const next = name?.trim()
              setName(null)
              if (next && next !== bot.name) updateBot(bot.id, { name: next })
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
            className="min-w-0 flex-1 bg-transparent font-display text-base font-semibold tracking-[-0.03em] outline-hidden"
          />
        </label>
        <Button
          variant="ghost"
          className={cn(
            'justify-start gap-2 px-3.5 text-[13px] text-destructive hover:bg-down-wash hover:text-destructive',
          )}
          onClick={onDelete}
        >
          <Trash2 className="size-4" />
          {t('botsPage.scriptMissingDelete')}
        </Button>
      </div>
    </>
  )
}
