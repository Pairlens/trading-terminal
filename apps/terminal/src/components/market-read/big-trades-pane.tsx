// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The large orders in this market, wherever they were placed.
 *
 * One exchange's tape shows one exchange's traders. This listens to the
 * busiest eight at once, puts the fills of each order back together, and keeps
 * only what is large for this pair. Exchanges give nobody their past trades,
 * so the list starts when the panel does and the header says since when; a
 * chain remembers, so a token starts with its whole day.
 */
import { memo, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  Body,
  ForPair,
  Lead,
  Nothing,
  Plot,
  Say,
  Waiting,
  WordButton,
  pathOf,
  readPrice,
  useScale,
} from './kit'
import type { BigTrades } from '@/hooks/use-big-trades'
import type { BigTrade } from '@/lib/market-read/big-trades'
import type { OnPair } from './kit'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useChainBigTrades, useExchangeBigTrades } from '@/hooks/use-big-trades'
import { useMarketCandles } from '@/hooks/use-market-candles'
import { useRoom } from '@/hooks/use-room'
import { formatCompactUsd } from '@/lib/format-price'
import { clockTime } from '@/lib/format-time'
import { TRADE_SIZES, flowOf, sizeFor } from '@/lib/market-read/big-trades'
import { isDexPairKey } from '@/lib/pairs'

const MOST_ROWS = 60
const MINUTE = 60_000

export function BigTradesPane() {
  return (
    <ForPair>
      {(on) =>
        isDexPairKey(on.pairKey) ? <OnChain {...on} /> : <OnExchanges {...on} />
      }
    </ForPair>
  )
}

function OnExchanges({ market, pairKey }: OnPair) {
  const [asked, setAsked] = useState<number | null>(null)
  const read = useExchangeBigTrades(market, pairKey, asked)
  return (
    <Trades market={market} onAsk={setAsked} pairKey={pairKey} read={read} />
  )
}

function OnChain({ market, pairKey }: OnPair) {
  const [asked, setAsked] = useState<number | null>(null)
  const read = useChainBigTrades(market, pairKey, asked)
  return (
    <Trades market={market} onAsk={setAsked} pairKey={pairKey} read={read} />
  )
}

/** The size that suits the pair, one below it and two above, round and round. */
function nextSize(current: number, suits: number): number {
  const at = TRADE_SIZES.findIndex((size) => size === suits)
  const offered = TRADE_SIZES.slice(Math.max(0, at - 1), at + 3)
  return offered.find((size) => size > current) ?? offered[0]
}

function Trades({
  market,
  pairKey,
  read,
  onAsk,
}: OnPair & { read: BigTrades; onAsk: (size: number) => void }) {
  const { t } = useTranslation()
  const [ref, roomy] = useRoom({ width: 560 })
  const [hot, setHot] = useState<string | null>(null)
  const { trades, atLeast, now, since, windowMs, venues, state } = read
  const { bought, sold, net } = useMemo(() => flowOf(trades), [trades])
  // The first size this pair was given is the one the choices stand around.
  const suits = useRef<number | null>(null)
  if (state === 'ready') suits.current ??= atLeast

  if (state === 'unsupported') {
    return (
      <Nothing
        body={t('marketRead.bigTrades.noneBody')}
        title={t('marketRead.bigTrades.noneTitle')}
      />
    )
  }
  if (state === 'loading') return <Waiting rows={7} />

  const minutes = Math.max(1, Math.round((now - since) / MINUTE))
  const long = minutes >= 120
  const size = (
    <WordButton
      onClick={() => onAsk(nextSize(atLeast, suits.current ?? sizeFor(null)))}
      title={t('marketRead.bigTrades.nextSize')}
    >
      {formatCompactUsd(atLeast)}
      <ChevronDown aria-hidden className="size-3" strokeWidth={2.5} />
    </WordButton>
  )

  const list = (
    <>
      {trades.length === 0 ? (
        <>
          <Lead>{t('marketRead.bigTrades.quiet')}</Lead>
          <Say>
            <Trans
              components={{ size }}
              i18nKey={
                venues > 1
                  ? 'marketRead.bigTrades.quietMany'
                  : 'marketRead.bigTrades.quietOne'
              }
              values={{ venues }}
            />
          </Say>
        </>
      ) : (
        <>
          <Lead className={net >= 0 ? 'text-up-text' : 'text-down-text'}>
            {net >= 0 ? '+' : '-'}
            {formatCompactUsd(Math.abs(net))}
          </Lead>
          <Say>
            <Trans
              components={{ size }}
              i18nKey={
                net >= 0
                  ? 'marketRead.bigTrades.moreBought'
                  : 'marketRead.bigTrades.moreSold'
              }
            />
          </Say>
          <div aria-hidden className="mt-2.5 flex h-1.5 shrink-0 gap-0.5">
            <i
              className="rounded-[3px] bg-up transition-[flex-grow] duration-400"
              style={{ flexGrow: bought, flexBasis: 0 }}
            />
            <i
              className="rounded-[3px] bg-down transition-[flex-grow] duration-400"
              style={{ flexGrow: sold, flexBasis: 0 }}
            />
          </div>
          <div className="mt-1.5 mb-2 flex shrink-0 justify-between gap-3 text-xs font-medium">
            <span className="text-up-text">
              {t('marketRead.bigTrades.bought', {
                amount: formatCompactUsd(bought),
              })}
            </span>
            <span className="text-down-text">
              {t('marketRead.bigTrades.sold', {
                amount: formatCompactUsd(sold),
              })}
            </span>
          </div>
          <Rows
            // Another size is another list: nothing in it is news.
            key={atLeast}
            hot={hot}
            onHot={setHot}
            trades={trades}
          />
        </>
      )}
    </>
  )

  return (
    <div className="h-full min-h-0" ref={ref}>
      {trades.length > 0 && (
        <PaneHeaderMetric>
          {long
            ? t('marketRead.bigTrades.countHours', {
                count: trades.length,
                hours: Math.round(minutes / 60),
              })
            : t('marketRead.bigTrades.countMinutes', {
                count: trades.length,
                minutes,
              })}
        </PaneHeaderMetric>
      )}
      {roomy ? (
        <div className="grid h-full min-h-0 grid-cols-[264px_minmax(0,1fr)] gap-5">
          <Body className="overflow-hidden">{list}</Body>
          <OnTheLine
            hot={hot}
            market={market}
            now={now}
            onHot={setHot}
            pairKey={pairKey}
            trades={trades}
            windowMs={windowMs}
          />
        </div>
      ) : (
        <Body className="overflow-hidden">{list}</Body>
      )}
    </div>
  )
}

type Linked = { hot: string | null; onHot: (id: string | null) => void }

function Rows({ trades, hot, onHot }: { trades: Array<BigTrade> } & Linked) {
  const { markets } = useAvailableMarkets()
  const [opened] = useState(() => Date.now())
  const venues = useMemo(
    () => new Map(markets.map((option) => [option.value, option])),
    [markets],
  )
  const largest = Math.sqrt(
    trades.reduce((most, trade) => Math.max(most, trade.notional), 1),
  )
  return (
    <ul
      className="no-scrollbar min-h-0 flex-1 overflow-y-auto"
      onPointerLeave={() => onHot(null)}
    >
      {trades.slice(0, MOST_ROWS).map((trade) => (
        <Row
          fresh={trade.ts > opened}
          hot={hot === trade.id}
          icon={venues.get(trade.market)?.iconUrl}
          id={trade.id}
          key={trade.id}
          notional={trade.notional}
          onHot={onHot}
          price={trade.price}
          share={Math.round((Math.sqrt(trade.notional) / largest) * 100)}
          side={trade.side}
          ts={trade.ts}
          venue={venues.get(trade.market)?.label ?? trade.market}
        />
      ))}
    </ul>
  )
}

const Row = memo(function Row({
  id,
  side,
  price,
  notional,
  ts,
  share,
  venue,
  icon,
  fresh,
  hot,
  onHot,
}: Omit<BigTrade, 'market'> & {
  /** Its length beside the largest, in percent. */
  share: number
  venue: string
  icon?: string
  /** It happened while the panel was watching. */
  fresh: boolean
  hot: boolean
  onHot: Linked['onHot']
}) {
  const { t, i18n } = useTranslation()
  const up = side === 'buy'
  return (
    <li
      className={cn(
        'relative grid h-[27px] grid-cols-[38px_18px_minmax(0,1fr)_auto] items-center gap-2 font-mono text-xs tabular-nums',
        fresh && 'read-new',
      )}
      onPointerEnter={() => onHot(id)}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-px right-0 rounded-[5px] transition-[width] duration-300',
          up ? 'bg-up-wash' : 'bg-down-wash',
          hot && 'outline-[1.5px] -outline-offset-1 outline-foreground',
        )}
        style={{ width: `${share}%` }}
      />
      <span className="relative text-muted-foreground">
        {clockTime(ts, i18n.language)}
      </span>
      {icon ? (
        <img
          alt={venue}
          className="relative size-[18px] rounded-[5px] object-cover"
          src={icon}
          title={venue}
        />
      ) : (
        <span className="sr-only">{venue}</span>
      )}
      <b
        className={cn(
          'relative font-semibold',
          up ? 'text-up-text' : 'text-down-text',
        )}
      >
        <span className="sr-only">
          {t(
            up ? 'marketRead.bigTrades.buy' : 'marketRead.bigTrades.sell',
          )}{' '}
        </span>
        {formatCompactUsd(notional)}
      </b>
      <span className="relative pr-[7px]">{readPrice(price)}</span>
    </li>
  )
})

/** The same trades where they happened: a circle each, as large as they were. */
function OnTheLine({
  market,
  pairKey,
  trades,
  now,
  windowMs,
  hot,
  onHot,
}: OnPair & {
  trades: Array<BigTrade>
  now: number
  windowMs: number
} & Linked) {
  const { t, i18n } = useTranslation()
  const day = windowMs > 120 * MINUTE
  const request = useMemo(
    () => ({
      market,
      pair: pairKey,
      timeframe: day ? ('15m' as const) : ('1m' as const),
      bars: Math.ceil(windowMs / ((day ? 15 : 1) * MINUTE)) + 1,
    }),
    [day, market, pairKey, windowMs],
  )
  const { candles } = useMarketCandles(request)
  const start = now - windowMs
  const line = candles.filter((candle) => candle.ts >= start)

  let low = Infinity
  let high = -Infinity
  for (const { close } of line) {
    low = Math.min(low, close)
    high = Math.max(high, close)
  }
  for (const { price } of trades) {
    low = Math.min(low, price)
    high = Math.max(high, price)
  }
  const y = useScale(low, high, 9)
  // The newest one is at the end of the line, and it needs room for its circle.
  const x = (ts: number) => ((ts - start) / windowMs) * 93
  if (!Number.isFinite(low)) return <div />

  const largest = trades.reduce((most, one) => Math.max(most, one.notional), 1)
  const radius = (trade: BigTrade) =>
    Math.max(4, 32 * Math.sqrt(trade.notional / largest))
  const bySize = [...trades]
    .sort((a, b) => b.notional - a.notional)
    .slice(0, 150)
  const named: Array<BigTrade> = []
  for (const trade of bySize.slice(0, 12)) {
    if (named.length === 3 || radius(trade) < 15) break
    const crowded = named.some(
      (other) =>
        Math.abs(x(other.ts) - x(trade.ts)) < 11 &&
        Math.abs(y(other.price) - y(trade.price)) < 16,
    )
    if (!crowded) named.push(trade)
  }
  const ticks = [0.12, 0.5, 0.88].map((part) => low + (high - low) * part)

  return (
    <div className="flex min-h-0 min-w-0 flex-col font-mono text-[11px] text-muted-foreground tabular-nums">
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-2">
        <div className="relative min-h-0 overflow-hidden">
          <Plot label={t('marketRead.bigTrades.plot')}>
            {ticks.map((tick) => (
              <path
                d={`M0 ${y(tick)}H100`}
                key={tick}
                stroke="var(--pane-rule)"
              />
            ))}
            <path
              d={pathOf(line.map(({ ts, close }) => [x(ts), y(close)]))}
              fill="none"
              stroke="var(--muted-foreground)"
              strokeLinejoin="round"
              strokeWidth={1.75}
            />
          </Plot>
          {bySize.map((trade) => (
            <span
              aria-hidden
              className={cn(
                'absolute -translate-1/2 rounded-full transition-opacity duration-150',
                trade.side === 'buy' ? 'bg-up' : 'bg-down',
                hot === null || hot === trade.id ? 'opacity-60' : 'opacity-15',
              )}
              key={trade.id}
              onPointerEnter={() => onHot(trade.id)}
              onPointerLeave={() => onHot(null)}
              style={{
                left: `${x(trade.ts)}%`,
                top: `${y(trade.price)}%`,
                width: radius(trade) * 2,
                height: radius(trade) * 2,
              }}
            />
          ))}
          {named.map((trade) => (
            <span
              className="pointer-events-none absolute -translate-1/2 rounded-[5px] bg-card px-1 font-sans text-xs leading-[1.4] font-semibold text-foreground"
              key={trade.id}
              style={{
                left: `${Math.min(94, Math.max(6, x(trade.ts)))}%`,
                top: `${y(trade.price)}%`,
              }}
            >
              {formatCompactUsd(trade.notional)}
            </span>
          ))}
        </div>
        <div className="relative">
          {/* Holds the column at the width of its widest price. */}
          <span className="invisible">{readPrice(high)}</span>
          {ticks.map((tick) => (
            <span
              className="absolute left-0 -translate-y-1/2"
              key={tick}
              style={{ top: `${y(tick)}%` }}
            >
              {readPrice(tick)}
            </span>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 justify-between pt-1.5 pr-18">
        {[0, 1 / 3, 2 / 3, 1].map((part) => (
          <span key={part}>
            {clockTime(start + windowMs * part, i18n.language)}
          </span>
        ))}
      </div>
    </div>
  )
}
