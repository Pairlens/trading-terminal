// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The round trips and the log of one bot. A ledger is read down one column at
 * a time ("how did the exits go", "which ones lost"), so every fact has a
 * column of its own. Point at a trade and its block lights up on the picture.
 */
import { memo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { formatQuantity, pnlClass } from './bot-display'
import type { BotEvent } from '@pairlens/bot-engine/types'
import type { BotTrade } from '@/stores/bot-runs-store'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { quoteMoney, quoteOf } from '@/lib/bots/quote-money'
import { formatTokenPrice } from '@/lib/format-price'
import { shortMoment } from '@/lib/format-time'

/** The engine's own words for why a trade closed, in ours. */
const EXIT_KEYS: Partial<Record<string, string>> = {
  'signal-exit': 'botsPage.page.exitSignal',
  'signal-flip': 'botsPage.page.exitFlip',
  'signal-entry': 'botsPage.page.exitSignal',
  'stop-loss': 'indicatorsPage.backtestExitStopLoss',
  'take-profit': 'indicatorsPage.backtestExitTakeProfit',
  'trailing-stop': 'indicatorsPage.backtestExitTrailingStop',
  'max-bars': 'indicatorsPage.backtestExitMaxBars',
}

const EVENT_TONE: Record<BotEvent['level'], string> = {
  error: 'text-destructive',
  warning: 'text-caution',
  info: 'text-foreground',
}

const ROWS = 'min-h-0 flex-1 overflow-auto px-3.5 pb-2.5 [scrollbar-width:thin]'
const HEADINGS =
  'sticky top-0 z-10 bg-card px-2 text-xs leading-7 text-muted-foreground'
const TRADE_GRID =
  'grid min-w-[700px] grid-cols-[44px_minmax(88px,1fr)_minmax(58px,0.8fr)_minmax(68px,0.9fr)_minmax(68px,0.9fr)_minmax(88px,1fr)_minmax(84px,1fr)_auto_minmax(72px,0.9fr)] items-center gap-x-3'
const EVENT_GRID =
  'grid grid-cols-[104px_minmax(0,1fr)_minmax(0,1.3fr)] items-baseline gap-x-3'

export const BotLedger = memo(function BotLedger({
  pair,
  trades,
  events,
  hot,
  onHot,
}: {
  pair: string
  trades: Array<BotTrade>
  events: Array<BotEvent>
  hot: string | null
  onHot: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'trades' | 'events'>('trades')
  return (
    <>
      <div
        role="tablist"
        aria-label={t('botsPage.page.ledger')}
        className="flex shrink-0 gap-0.5 px-3.5 pt-2.5 pb-1"
      >
        {(['trades', 'events'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={cn(PICK, tab === id && PICK_ON)}
            onClick={() => setTab(id)}
          >
            {t(id === 'trades' ? 'botsPage.tabTrades' : 'botsPage.tabEvents')}
          </button>
        ))}
      </div>
      {tab === 'trades' ? (
        <Trades pair={pair} trades={trades} hot={hot} onHot={onHot} />
      ) : (
        <Events events={events} />
      )}
    </>
  )
})

function Nothing({ children }: { children: string }) {
  return (
    <p className="m-auto max-w-[44ch] px-4 py-8 text-center text-sm leading-[1.45] text-balance text-muted-foreground">
      {children}
    </p>
  )
}

function Trades({
  pair,
  trades,
  hot,
  onHot,
}: {
  pair: string
  trades: Array<BotTrade>
  hot: string | null
  onHot: (id: string | null) => void
}) {
  const { t, i18n } = useTranslation()
  if (trades.length === 0) return <Nothing>{t('botsPage.tradesEmpty')}</Nothing>
  const quote = quoteOf(pair)
  const right = 'text-right'
  return (
    <div role="table" className={ROWS} onPointerLeave={() => onHot(null)}>
      <div role="row" className={cn(TRADE_GRID, HEADINGS)}>
        <span role="columnheader">{t('botsPage.tradeSide')}</span>
        <span role="columnheader">{t('botsPage.tradeEntry')}</span>
        <span role="columnheader" className={right}>
          {t('botsPage.tradeSize')}
        </span>
        <span role="columnheader" className={right}>
          {t('botsPage.page.entryPrice')}
        </span>
        <span role="columnheader" className={right}>
          {t('botsPage.page.exitPrice')}
        </span>
        <span role="columnheader">{t('botsPage.tradeExit')}</span>
        <span role="columnheader">{t('botsPage.tradeReason')}</span>
        <span role="columnheader">{t('botsPage.tradeMode')}</span>
        <span role="columnheader" className={right}>
          {t('botsPage.tradePnl')}
        </span>
      </div>
      {trades.map((trade) => {
        const reason = trade.exitReason
        const known = reason ? EXIT_KEYS[reason] : undefined
        return (
          <div
            key={trade.id}
            role="row"
            tabIndex={0}
            onPointerEnter={() => onHot(trade.id)}
            onFocus={() => onHot(trade.id)}
            onBlur={() => onHot(null)}
            className={cn(
              TRADE_GRID,
              'h-[30px] rounded-[9px] px-2 font-mono text-[12.5px] tabular-nums outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
              hot === trade.id && 'bg-raised',
            )}
          >
            <b
              role="cell"
              className={cn(
                'font-text text-[13.5px] font-semibold',
                trade.direction === 'long' ? 'text-up' : 'text-down',
              )}
            >
              {t(
                trade.direction === 'long'
                  ? 'botsPage.sideLong'
                  : 'botsPage.sideShort',
              )}
            </b>
            <span
              role="cell"
              className="truncate font-text text-[13px] text-muted-foreground"
            >
              {shortMoment(trade.entryTs, i18n.language)}
            </span>
            <span role="cell" className={right}>
              {formatQuantity(trade.quantity)}
            </span>
            <span role="cell" className={right}>
              {formatTokenPrice(trade.entryPrice)}
            </span>
            <span role="cell" className={right}>
              {trade.exitPrice === null
                ? '--'
                : formatTokenPrice(trade.exitPrice)}
            </span>
            <span
              role="cell"
              className="truncate font-text text-[13px] text-muted-foreground"
            >
              {trade.exitTs === null
                ? t('botsPage.tradeOpen')
                : shortMoment(trade.exitTs, i18n.language)}
            </span>
            <span
              role="cell"
              className="truncate font-text text-[13px] text-muted-foreground"
            >
              {known ? t(known) : (reason ?? '--')}
            </span>
            <span
              role="cell"
              className={cn(
                'font-text text-[13px]',
                trade.mode === 'live'
                  ? 'font-semibold'
                  : 'text-muted-foreground',
              )}
            >
              {t(
                trade.mode === 'live'
                  ? 'botsPage.modeLive'
                  : 'botsPage.modePaper',
              )}
            </span>
            <span
              role="cell"
              className={cn(
                right,
                trade.pnl === null
                  ? 'text-muted-foreground'
                  : pnlClass(trade.pnl),
              )}
            >
              {trade.pnl === null
                ? '--'
                : quoteMoney(trade.pnl, quote, { signed: true })}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** The log, with the time in its own column so the messages line up. */
function Events({ events }: { events: Array<BotEvent> }) {
  const { t, i18n } = useTranslation()
  if (events.length === 0) return <Nothing>{t('botsPage.eventsEmpty')}</Nothing>
  return (
    <div role="table" className={ROWS}>
      <div role="row" className={cn(EVENT_GRID, HEADINGS)}>
        <span role="columnheader">{t('botsPage.eventTime')}</span>
        <span role="columnheader">{t('botsPage.eventMessage')}</span>
        <span role="columnheader">{t('botsPage.eventDetail')}</span>
      </div>
      {events.map((event) => (
        <div
          key={event.id}
          role="row"
          className={cn(
            EVENT_GRID,
            'rounded-[9px] px-2 py-1.5 text-[13px] leading-[1.35] hover:bg-well',
          )}
        >
          <span role="cell" className="text-muted-foreground tabular-nums">
            {shortMoment(event.ts, i18n.language)}
          </span>
          <b role="cell" className={cn('font-medium', EVENT_TONE[event.level])}>
            {event.message}
          </b>
          <span role="cell" className="break-words text-muted-foreground">
            {event.detail ?? ''}
          </span>
        </div>
      ))}
    </div>
  )
}
