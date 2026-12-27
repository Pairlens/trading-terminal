// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How far the price is expected to get, from what people pay for options.
 *
 * It says how far and never which way, so nothing here is green or red.
 */
import { useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  Body,
  Choices,
  Foot,
  ForPair,
  Lead,
  Nothing,
  Plot,
  Say,
  Waiting,
  pathOf,
  readLevel,
  useCoinName,
  useScale,
} from './kit'
import type { Candle } from '@pairlens/shared/types'
import type {
  OptionsExpiry,
  OptionsSummary,
} from '@pairlens/shared/instrument-types'
import type { OnPair, Point } from './kit'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PaneNoticeButton } from '@/components/panes/pane-notice'
import { useCalmPrice } from '@/hooks/use-calm-price'
import { useMarketCandles } from '@/hooks/use-market-candles'
import { useOptionsSummary } from '@/hooks/use-options-summary'
import { useRoom } from '@/hooks/use-room'
import { dayText } from '@/lib/format-time'
import {
  chooseExpiries,
  firstExpiry,
  leaning,
  rangeAt,
} from '@/lib/market-read/expected-move'
import { splitPairAssets } from '@/lib/pairs'

/** What the price did before, for scale. */
const DAYS = 45

export function ExpectedMovePane() {
  return <ForPair>{(on) => <Move {...on} />}</ForPair>
}

function Move({ market, pairKey }: OnPair) {
  const { t } = useTranslation()
  const name = useCoinName(market, pairKey)
  const { base } = splitPairAssets(pairKey)
  // Asked about another coin from the notice below. The board stays where it is.
  const [other, setOther] = useState<string | null>(null)
  const coin = other ?? base
  const { data, coins, state } = useOptionsSummary(coin)

  if (state === 'loading') return <Waiting rows={5} />
  if (state === 'no-provider') {
    return (
      <Nothing
        body={t('marketRead.expectedMove.offBody')}
        title={t('marketRead.expectedMove.offTitle')}
      />
    )
  }
  if (state === 'failed' || (state === 'ready' && !data)) {
    return (
      <Nothing
        body={t('marketRead.expectedMove.failedBody')}
        title={t('marketRead.expectedMove.failedTitle')}
      />
    )
  }
  if (state === 'none' || !data) {
    return (
      <Nothing
        body={t('marketRead.expectedMove.noneBody')}
        title={t('marketRead.expectedMove.noneTitle', {
          coin: other ?? name,
        })}
      >
        {coins.slice(0, 3).map((one) => (
          <PaneNoticeButton key={one} onClick={() => setOther(one)} quiet>
            {t('marketRead.expectedMove.see', { coin: one })}
          </PaneNoticeButton>
        ))}
      </Nothing>
    )
  }
  return (
    <Reading
      // Another coin has no price on this board, so the options' own is used.
      on={other ? null : { market, pairKey }}
      onBack={other ? () => setOther(null) : undefined}
      back={name}
      options={data}
    />
  )
}

function Reading({
  options,
  on,
  back,
  onBack,
}: {
  options: OptionsSummary
  on: OnPair | null
  /** The coin of the board, when this is about another one. */
  back: string
  onBack?: () => void
}) {
  const { t, i18n } = useTranslation()
  const [ref, roomy] = useRoom({ width: 560 })
  const live = useCalmPrice(on?.market ?? '', on?.pairKey ?? '', 2000)
  const request = useMemo(
    () =>
      on && {
        market: on.market,
        pair: on.pairKey,
        timeframe: '1d' as const,
        bars: DAYS,
      },
    [on?.market, on?.pairKey],
  )
  const { candles } = useMarketCandles(request)
  const [picked, setPicked] = useState<number | null>(null)

  const chosen = useMemo(
    () => chooseExpiries(options.expiries, Date.now()),
    [options],
  )
  const expiry =
    chosen.find((one) => one.expiry === picked) ??
    firstExpiry(chosen, Date.now())
  if (!expiry) {
    return (
      <Nothing
        body={t('marketRead.expectedMove.failedBody')}
        title={t('marketRead.expectedMove.failedTitle')}
      />
    )
  }
  const price = live ?? candles.at(-1)?.close ?? expiry.underlying
  const range = rangeAt(price, expiry.expectedMovePct, 1)

  const answer = (
    <>
      <Lead>±{expiry.expectedMovePct.toFixed(1)}%</Lead>
      <Say className="[&_b]:font-mono [&_b]:tabular-nums">
        <Trans
          components={{ b: <b /> }}
          i18nKey="marketRead.expectedMove.say"
          values={{
            day: dayText(expiry.expiry, i18n.language),
            low: readLevel(range.low),
            high: readLevel(range.high),
          }}
        />
      </Say>
      <Choices
        className="mt-3 mb-2.5 [&>button]:px-2"
        label={t('marketRead.expectedMove.until')}
        onChange={setPicked}
        options={chosen.map((one) => ({
          value: one.expiry,
          label: shortDay(one.expiry, i18n.language),
        }))}
        value={expiry.expiry}
      />
    </>
  )
  const cone = (
    <Cone
      candles={candles}
      className={roomy ? 'min-h-40 flex-1' : 'h-[156px] shrink-0'}
      expiry={expiry}
      price={price}
    />
  )
  const facts = <Facts expiry={expiry} options={options} />
  const foot = (
    <Foot>
      {t('marketRead.expectedMove.foot')}
      {onBack && (
        <>
          {' '}
          <button
            className="cursor-pointer font-medium text-foreground underline underline-offset-2"
            onClick={onBack}
            type="button"
          >
            {t('marketRead.expectedMove.back', { coin: back })}
          </button>
        </>
      )}
    </Foot>
  )

  return (
    <div className="h-full min-h-0" ref={ref}>
      <PaneHeaderMetric>
        {onBack
          ? t('marketRead.on', { coin: options.coin, venue: options.source })
          : t('marketRead.expectedMove.from', { source: options.source })}
      </PaneHeaderMetric>
      {roomy ? (
        <div className="grid h-full min-h-0 grid-cols-[264px_minmax(0,1fr)] gap-5">
          <Body>
            {answer}
            {facts}
          </Body>
          <Body>
            {cone}
            {foot}
          </Body>
        </div>
      ) : (
        <Body>
          {answer}
          {cone}
          {facts}
          {foot}
        </Body>
      )}
    </div>
  )
}

/** Where now stands, and the day itself, in percent of the drawing. */
const NOW = 54
const STEPS = 24

function Cone({
  candles,
  expiry,
  price,
  className,
}: {
  candles: ReadonlyArray<Candle>
  expiry: OptionsExpiry
  price: number
  className: string
}) {
  const { t, i18n } = useTranslation()
  const { expectedMovePct: move } = expiry
  // The last candle is the price now, whatever minute it was read in.
  const closes = [...candles.slice(0, -1).map(({ close }) => close), price]
  const far = rangeAt(price, move * 2, 1)
  const near = rangeAt(price, move, 1)
  const y = useScale(
    Math.min(far.low, ...closes),
    Math.max(far.high, ...closes),
    3,
  )
  const start = closes.length > 1 ? NOW : 4
  const before = closes.map((close, i): Point => [
    (i / Math.max(1, closes.length - 1)) * start,
    y(close),
  ])
  const spread = (width: number) => {
    const edges = Array.from({ length: STEPS + 1 }, (_, i) => {
      const along = i / STEPS
      const { low, high } = rangeAt(price, move * width, along)
      return { x: start + along * (100 - start), low: y(low), high: y(high) }
    })
    return `${pathOf([
      ...edges.map(({ x, high }): Point => [x, high]),
      ...edges.reverse().map(({ x, low }): Point => [x, low]),
    ])}z`
  }
  const day = shortDay(expiry.expiry, i18n.language)
  return (
    <div
      className={cn(
        'relative font-mono text-[11px] leading-none text-muted-foreground',
        className,
      )}
    >
      <div className="absolute inset-0 right-16 bottom-5">
        <Plot
          label={t('marketRead.expectedMove.plot', {
            day: dayText(expiry.expiry, i18n.language),
          })}
        >
          <path d={spread(2)} fill="var(--foreground)" fillOpacity={0.08} />
          <path d={spread(1)} fill="var(--foreground)" fillOpacity={0.17} />
          <path
            d={`M${start} ${y(price)}H100`}
            fill="none"
            stroke="var(--muted-foreground)"
            strokeDasharray="3 4"
          />
          {before.length > 1 && (
            <path
              d={pathOf(before)}
              fill="none"
              stroke="var(--foreground)"
              strokeLinejoin="round"
              strokeWidth={1.75}
            />
          )}
        </Plot>
        <i
          className="absolute size-2 -translate-1/2 rounded-full bg-foreground"
          style={{ left: `${start}%`, top: `${y(price)}%` }}
        />
        <Level at={y(near.high)} strong value={near.high} />
        {/* Under a third of the drawing apart, the three would touch. */}
        {y(near.low) - y(near.high) > 24 && (
          <Level at={y(price)} value={price} />
        )}
        <Level at={y(near.low)} strong value={near.low} />
        <span
          className="absolute top-full mt-2 -translate-x-1/2"
          style={{ left: `${Math.max(start, 6)}%` }}
        >
          {t('marketRead.now')}
        </span>
        <span className="absolute top-full right-0 mt-2">{day}</span>
      </div>
    </div>
  )
}

function Level({
  at,
  value,
  strong = false,
}: {
  at: number
  value: number
  strong?: boolean
}) {
  return (
    <span
      className={cn(
        'absolute left-full ml-2 -translate-y-1/2 whitespace-nowrap',
        strong && 'font-semibold text-foreground',
      )}
      style={{ top: `${at}%` }}
    >
      {readLevel(value)}
    </span>
  )
}

function Facts({
  options,
  expiry,
}: {
  options: OptionsSummary
  expiry: OptionsExpiry
}) {
  const { t } = useTranslation()
  const { putCallRatio, maxPain } = expiry
  const { volatility } = options
  return (
    <dl className="mt-2.5 shrink-0 text-[12.5px]">
      {putCallRatio !== null && (
        <Fact
          name={t('marketRead.expectedMove.puts')}
          note={t(`marketRead.expectedMove.${leaning(putCallRatio)}`)}
        >
          {putCallRatio.toFixed(2)}
        </Fact>
      )}
      {maxPain !== null && (
        <Fact
          name={t('marketRead.expectedMove.pain')}
          note={t('marketRead.expectedMove.painNote')}
        >
          ${maxPain.toLocaleString('en-US')}
        </Fact>
      )}
      {volatility && (
        <Fact
          name={t('marketRead.expectedMove.fear')}
          note={t('marketRead.expectedMove.fearNote', {
            count: Math.round((Date.now() - volatility.since) / 86_400_000),
          })}
          track={
            ((volatility.now - volatility.low) /
              Math.max(1e-9, volatility.high - volatility.low)) *
            100
          }
        >
          {Math.round(volatility.now)}
        </Fact>
      )}
    </dl>
  )
}

function Fact({
  name,
  note,
  track,
  children,
}: {
  name: string
  note: string
  /** Where it stands on its own range, in percent. */
  track?: number
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-(--pane-rule) py-1.5">
      <dt className="leading-snug text-muted-foreground">{name}</dt>
      <dd className="text-right font-mono font-medium tabular-nums">
        {children}
      </dd>
      {track !== undefined && (
        <dd aria-hidden className="col-span-2">
          <span className="relative mt-2 mb-1 block h-1 rounded-full bg-key">
            <i
              className="absolute top-1/2 size-2 -translate-1/2 rounded-full bg-foreground"
              style={{ left: `${Math.min(100, Math.max(0, track))}%` }}
            />
          </span>
        </dd>
      )}
      <dd className="col-span-2 text-[11.5px] leading-snug text-muted-foreground">
        {note}
      </dd>
    </div>
  )
}

const shortDay = (at: number, language: string): string =>
  new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }).format(
    at,
  )
