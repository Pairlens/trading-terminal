// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How much to buy, asked the way it should be: from what being wrong may cost.
 *
 * It never places anything. The amount goes to the ticket, and the ticket asks
 * for the press, checks the limits and says whose money it is.
 */
import { useEffect, useMemo, useState } from 'react'
import { Check } from 'lucide-react'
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
  PlotCandles,
  Say,
  Waiting,
  readLevel,
  useCoinName,
  useScale,
} from './kit'
import type { Candle } from '@pairlens/shared/types'
import type { PositionPlan } from '@/lib/market-read/position-plan'
import type { ScrubOptions } from '@/components/chrome/use-scrub'
import type { OnPair } from './kit'
import { useScrub } from '@/components/chrome/use-scrub'
import { StatRow } from '@/components/panes/figures'
import { PaneNoticeButton } from '@/components/panes/pane-notice'
import { StoppedSlip } from '@/components/terminal/ticket/ticket-parts'
import { useCalmPrice } from '@/hooks/use-calm-price'
import { useMarketCandles } from '@/hooks/use-market-candles'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { usePortfolioValue } from '@/hooks/use-portfolio-value'
import { usePaneWallet } from '@/lib/layout/pane-context'
import { useMarketData } from '@/lib/market-data-provider'
import {
  planPosition,
  startingLevels,
  tidyPrice,
  withAmount,
} from '@/lib/market-read/position-plan'
import { isPerpPairKey, splitPairAssets } from '@/lib/pairs'
import { readNumber } from '@/lib/read-number'
import { priceUsdFor } from '@/lib/risk/position-size'
import { balanceScopeFor } from '@/lib/venues/credential-alias'
import { dexBalanceCredentialKey } from '@/stores/balances-store'
import { usePaneAddRequestStore } from '@/stores/pane-add-request-store'
import { useRiskConfigStore } from '@/stores/risk-config-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import { ticketKey, useTicketDraftStore } from '@/stores/ticket-draft-store'

type Side = 'buy' | 'sell'
type LevelId = 'target' | 'entry' | 'stop'
type Levels = Record<LevelId, number>

const BARS = 70
/** Room for the next candles, and for the names of the lines. */
const SLOTS = 78
/** Three days of 4h candles: the low people put a stop under. */
const RECENT = 18
/** The closest two lines may get, as a share of the price. */
const GAP = 0.002
/** Until somebody connects an account or types their own. */
const EXAMPLE = 10_000

export function PositionSizePane() {
  return <ForPair>{(on) => <Size {...on} />}</ForPair>
}

function Size({ market, pairKey }: OnPair) {
  const { t } = useTranslation()
  const coin = useCoinName(market, pairKey)
  const price = useCalmPrice(market, pairKey)
  const request = useMemo(
    () => ({ market, pair: pairKey, timeframe: '4h' as const, bars: BARS }),
    [market, pairKey],
  )
  const { candles, state } = useMarketCandles(request)
  const now = price ?? candles.at(-1)?.close ?? null

  if (now === null) {
    if (state === 'loading') return <Waiting rows={6} />
    return (
      <Nothing
        body={t('marketRead.positionSize.noneBody')}
        title={t('marketRead.positionSize.noneTitle', { coin })}
      />
    )
  }
  return (
    <Plan
      candles={candles}
      coin={coin}
      market={market}
      now={now}
      pairKey={pairKey}
      waiting={state === 'loading'}
    />
  )
}

function Plan({
  market,
  pairKey,
  coin,
  now,
  candles,
  waiting,
}: OnPair & {
  coin: string
  now: number
  candles: Array<Candle>
  waiting: boolean
}) {
  const { t } = useTranslation()
  const perp = isPerpPairKey(pairKey)
  const { quote } = splitPairAssets(pairKey)
  const [side, setSide] = useState<Side>('buy')
  const [risk, setRisk] = usePersistedState('position-size.risk', 1)
  const { capital, setCapital, limitPct } = useCapital(market, quote, perp)

  // Null until somebody moves it: until then it is whatever the price is.
  const [moved, setMoved] = useState<Partial<Levels>>({})
  const [start, setStart] = useState<Levels | null>(null)
  const [lowered, setLowered] = useState(false)
  // The starting stop hangs under the last days, so it waits for them.
  if (!start && !waiting) {
    setStart(startingLevels(now, candles.slice(-RECENT)))
  }
  const levels = useMemo((): Levels => {
    const from = start ?? startingLevels(now, [])
    const flip = (value: number) =>
      side === 'buy'
        ? value
        : Math.max(from.entry * 0.01, 2 * from.entry - value)
    return {
      entry: moved.entry ?? now,
      stop: moved.stop ?? tidyPrice(flip(from.stop)),
      target: moved.target ?? tidyPrice(flip(from.target)),
    }
  }, [moved, now, side, start])

  const change = (part: Partial<Levels>) => {
    setLowered(false)
    setMoved((was) => ({ ...was, ...part }))
  }
  const again = (next: Side = side) => {
    setSide(next)
    setMoved({})
    setStart(startingLevels(now, candles.slice(-RECENT)))
    setLowered(false)
  }

  const full = planPosition({
    capital,
    riskPct: risk,
    ...levels,
    limitPct: limitPct ?? (perp ? 0 : 100),
  })
  const plan = full?.side === side ? full : null
  const shown =
    plan && lowered && plan.most !== null ? withAmount(plan, plan.most) : plan

  return (
    <Body>
      {perp && (
        <Choices
          className="mb-2"
          label={t('marketRead.positionSize.side')}
          onChange={(next: Side) => again(next)}
          options={[
            { value: 'buy', label: t('terminal.trade.buy') },
            { value: 'sell', label: t('terminal.trade.sell') },
          ]}
          value={side}
        />
      )}
      <p className="shrink-0 text-[13.5px] leading-[1.75] text-muted-foreground">
        <Trans
          components={{
            risk: (
              <ScrubWord
                label={t('marketRead.positionSize.risk')}
                max={5}
                min={0.1}
                onChange={(value) => {
                  setLowered(false)
                  setRisk(Math.min(100, value))
                }}
                read={readNumber}
                soft
                step={0.1}
                text={`${Number(risk.toFixed(2))}%`}
                value={risk}
              />
            ),
            have: (
              <ScrubWord
                label={t('marketRead.positionSize.capital', { quote })}
                min={0}
                onChange={(value) => {
                  setLowered(false)
                  setCapital(value)
                }}
                read={readNumber}
                step={stepOf(capital) * 10}
                text={`${readAmount(capital)} ${quote}`}
                value={capital}
              />
            ),
          }}
          i18nKey="marketRead.positionSize.ask"
        />
      </p>
      <Lines
        candles={candles}
        levels={levels}
        now={now}
        onChange={change}
        side={side}
      />
      {shown ? (
        <>
          <Lead>
            {readAmount(shown.amount)}{' '}
            <small className="font-sans text-sm font-medium tracking-normal text-muted-foreground">
              {quote}
            </small>
          </Lead>
          <Say className="mb-1.5">
            {t(
              side === 'buy'
                ? 'marketRead.positionSize.toBuy'
                : 'marketRead.positionSize.toSell',
              { units: readUnits(shown.units), coin },
            )}
          </Say>
          <dl className="shrink-0 divide-y divide-(--pane-rule) border-t border-(--pane-rule)">
            <StatRow label={t('marketRead.positionSize.ifStop')}>
              <span className="text-down-text">
                -{readAmount(shown.lose, 2)}
              </span>
            </StatRow>
            <StatRow label={t('marketRead.positionSize.ifTarget')}>
              <span className="text-up-text">+{readAmount(shown.win, 2)}</span>
            </StatRow>
            <StatRow label={t('marketRead.positionSize.ratio')}>
              {shown.ratio.toFixed(1)}
            </StatRow>
          </dl>
          {shown.most !== null ? (
            <div className="read-new mt-2.5 shrink-0">
              <StoppedSlip
                body={
                  limitPct === null
                    ? t('marketRead.positionSize.overAll', {
                        share: Math.round(shown.share),
                      })
                    : t('marketRead.positionSize.overLimit', {
                        share: Math.round(shown.share),
                        limit: limitPct,
                      })
                }
                lowerLabel={t('terminal.trade.lowerTo', {
                  amount: `${readAmount(shown.most)} ${quote}`,
                })}
                onLower={() => setLowered(true)}
                onSettings={() =>
                  useSettingsDialogStore.getState().open('risk')
                }
                settingsLabel={t('terminal.trade.riskSettings')}
                title={t(
                  limitPct === null
                    ? 'marketRead.positionSize.overAllTitle'
                    : 'marketRead.positionSize.overLimitTitle',
                )}
              />
            </div>
          ) : (
            <PutInTicket
              market={market}
              pairKey={pairKey}
              plan={shown}
              price={moved.entry ?? null}
            />
          )}
          <Foot>
            {moved.entry !== undefined && atOnce(side, moved.entry, now)
              ? t(
                  side === 'buy'
                    ? 'marketRead.positionSize.buysAtOnce'
                    : 'marketRead.positionSize.sellsAtOnce',
                )
              : t('marketRead.positionSize.foot')}
          </Foot>
        </>
      ) : (
        <div className="shrink-0">
          <Say className="mt-0 mb-2.5">
            {capital > 0
              ? t('marketRead.positionSize.past')
              : t('marketRead.positionSize.nothingToLose')}
          </Say>
          {capital > 0 && (
            <PaneNoticeButton onClick={() => again()}>
              {t('marketRead.positionSize.again')}
            </PaneNoticeButton>
          )}
        </div>
      )}
    </Body>
  )
}

/** A limit order on the wrong side of the price is a market order. */
const atOnce = (side: Side, entry: number, now: number) =>
  side === 'buy' ? entry > now * 1.001 : entry < now * 0.999

/**
 * What there is to lose from: the account this ticket would trade with, else
 * everything connected, else a round number to play with. Each can be typed
 * over, because nobody keeps all of it on one exchange.
 */
function useCapital(market: string, quote: string, perp: boolean) {
  const { availableMarkets } = useMarketData()
  const wallet = usePaneWallet()
  const venue = availableMarkets.find(({ marketId }) => marketId === market)
  const onChain = venue?.walletChain != null
  const scope = !wallet
    ? undefined
    : onChain
      ? dexBalanceCredentialKey(wallet.walletId, market)
      : balanceScopeFor(wallet.walletId, market)
  const { totalValueUsd, priceUsd } = usePortfolioValue(scope)
  const quoteUsd = priceUsdFor(quote, priceUsd)
  const own =
    quoteUsd !== null && totalValueUsd > 1 ? totalValueUsd / quoteUsd : null

  const [example, setExample] = usePersistedState(
    'position-size.capital',
    EXAMPLE,
  )
  const [typed, setTyped] = useState<number | null>(null)
  const limit = useRiskConfigStore((s) => s.maxPositionSize)
  const limitAction = useRiskConfigStore((s) => s.positionSizeAction)
  return {
    capital: typed ?? own ?? example,
    setCapital: own === null ? setExample : setTyped,
    // The ticket holds an exchange account to it, and never a wallet.
    limitPct:
      limit > 0 && limitAction !== 'off' && !onChain && (perp || limit < 100)
        ? limit
        : null,
  }
}

function ScrubWord(scrub: ScrubOptions) {
  const { t } = useTranslation()
  const { typing, handle, field } = useScrub<HTMLSpanElement>(scrub)
  return (
    <span
      {...handle}
      className="inline-flex h-[22px] cursor-ew-resize touch-none items-center rounded-[7px] bg-raised px-1.5 align-[-1px] text-[12.5px] leading-none font-semibold text-foreground tabular-nums outline-hidden select-none focus-visible:ring-2 focus-visible:ring-ring"
      title={t('flow.dragToChange')}
    >
      {typing ? (
        <input {...field} className="w-20 bg-transparent outline-hidden" />
      ) : (
        scrub.text
      )}
    </span>
  )
}

const LOOK = {
  target: {
    wash: 'bg-up-wash',
    line: 'bg-up-fill',
    tag: 'bg-up-fill text-money-ink',
  },
  entry: {
    wash: '',
    line: 'bg-foreground',
    tag: 'bg-foreground text-background',
  },
  stop: {
    wash: 'bg-down-wash',
    line: 'bg-down-fill',
    tag: 'bg-down-fill text-money-ink',
  },
} satisfies Record<LevelId, unknown>

function Lines({
  candles,
  levels,
  side,
  now,
  onChange,
}: {
  candles: Array<Candle>
  levels: Levels
  side: Side
  now: number
  onChange: (part: Partial<Levels>) => void
}) {
  const { t } = useTranslation()
  // While a line is in the hand the drawing keeps its scale, or the line would
  // run away from under the finger.
  const [held, setHeld] = useState<{ low: number; high: number } | null>(null)
  const lowest = Math.min(
    ...Object.values(levels),
    ...candles.map((bar) => bar.low),
  )
  const highest = Math.max(
    ...Object.values(levels),
    ...candles.map((bar) => bar.high),
  )
  // Room for a whole price tag past the outermost line, at the smallest height.
  const room = (highest - lowest) * 0.1
  const fits = { low: Math.max(0, lowest - room), high: highest + room }
  const { low, high } = held ?? fits
  const y = useScale(low, high, 0)
  const step = stepOf(levels.entry)
  const gap = Math.max(step, levels.entry * GAP)
  const buying = side === 'buy'
  const { entry, stop, target } = levels
  // Above and below the entry, whichever of the two is which.
  const reach = {
    target: buying
      ? { min: entry + gap, max: high }
      : { min: low, max: entry - gap },
    stop: buying
      ? { min: low, max: entry - gap }
      : { min: entry + gap, max: high },
    entry: buying
      ? { min: stop + gap, max: target - gap }
      : { min: target + gap, max: stop - gap },
  } satisfies Record<LevelId, { min: number; max: number }>

  return (
    <div className="relative my-2.5 min-h-[136px] flex-1 touch-none overflow-hidden rounded-[8px]">
      <div className="absolute inset-y-0 right-[68px] left-0">
        {(['target', 'stop'] as const).map((id) => {
          const from = y(levels[id])
          const to = y(entry)
          return (
            <i
              className={cn('absolute inset-x-0', LOOK[id].wash)}
              key={id}
              style={{
                top: `${Math.min(from, to)}%`,
                height: `${Math.abs(from - to)}%`,
              }}
            />
          )
        })}
        <Plot>
          <PlotCandles candles={candles} slots={SLOTS} y={y} />
        </Plot>
      </div>
      {(['target', 'stop', 'entry'] as const).map((id) => (
        <Line
          id={id}
          key={id}
          label={t(
            id === 'entry'
              ? buying
                ? 'marketRead.positionSize.buyAt'
                : 'marketRead.positionSize.sellAt'
              : `marketRead.positionSize.${id}`,
          )}
          onChange={(price, dragging) => {
            if (dragging) setHeld((was) => was ?? fits)
            onChange({ [id]: tidyPrice(price) })
          }}
          onLetGo={() => setHeld(null)}
          reach={reach[id]}
          span={high - low}
          step={step}
          top={y(levels[id])}
          value={levels[id]}
          waits={id === 'entry' && entry === now}
        />
      ))}
    </div>
  )
}

function Line({
  id,
  label,
  value,
  top,
  step,
  span,
  reach,
  waits,
  onChange,
  onLetGo,
}: {
  id: LevelId
  label: string
  value: number
  top: number
  step: number
  /** What the whole drawing covers, for how far one pixel goes. */
  span: number
  reach: { min: number; max: number }
  /** It follows the price until somebody takes it. */
  waits: boolean
  onChange: (price: number, held: boolean) => void
  onLetGo: () => void
}) {
  const { t } = useTranslation()
  const { typing, handle, field } = useScrub({
    label,
    value,
    text: readLevel(value),
    read: readNumber,
    ...reach,
    soft: id !== 'entry',
    step,
    axis: 'y',
    pixels: (element) =>
      ((element.parentElement?.clientHeight ?? 200) * step) / span,
    onChange,
    onDragged: onLetGo,
  })
  return (
    <div
      {...handle}
      className="group absolute inset-x-0 -mt-3.5 flex h-7 cursor-ns-resize touch-none items-center justify-between outline-hidden select-none"
      style={{ top: `${top}%` }}
      title={t('flow.dragToChange')}
    >
      <i
        aria-hidden
        className={cn(
          'absolute top-1/2 right-[68px] left-0 h-[1.5px] -translate-y-1/2',
          LOOK[id].line,
        )}
      />
      <span className="relative ml-1.5 flex h-5 items-center rounded-[6px] bg-card/80 px-1.5 text-[11.5px] font-semibold">
        {label}
        {waits && (
          <span className="ml-1 font-normal text-muted-foreground">
            {t('marketRead.now')}
          </span>
        )}
      </span>
      <b
        className={cn(
          'relative flex h-[22px] w-16 items-center justify-center rounded-[6px] font-mono text-[11.5px] leading-none font-semibold tabular-nums outline-offset-2 group-hover:outline-2 group-hover:outline-foreground group-focus-visible:outline-2 group-focus-visible:outline-foreground',
          LOOK[id].tag,
        )}
      >
        {typing ? (
          <input
            {...field}
            className="w-full bg-transparent text-center outline-hidden"
          />
        ) : (
          readLevel(value)
        )}
      </b>
    </div>
  )
}

/** How long the button says so before it can be pressed again. */
const SAYS_FOR = 2600

function PutInTicket({
  market,
  pairKey,
  plan,
  price,
}: OnPair & { plan: PositionPlan; price: number | null }) {
  const { t } = useTranslation()
  const open = useTicketDraftStore((s) => s.open)
  const draft = useTicketDraftStore((s) => s.draft)
  const [done, setDone] = useState(false)
  const key = ticketKey(market, pairKey)
  const ready = open.includes(key)
  // This panel can be kept on one pair while the board moves on.
  const elsewhere = !ready && open.length > 0

  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => setDone(false), SAYS_FOR)
    return () => clearTimeout(timer)
  }, [done])

  const put = () => {
    useTicketDraftStore.getState().put({
      market,
      pairKey,
      side: plan.side,
      size: { amount: plan.amount, units: plan.units },
      price,
      at: Date.now(),
    })
    // No ticket on this board yet: the reader places one, and it is filled.
    if (!ready) usePaneAddRequestStore.getState().requestPane('trade-entry')
    setDone(true)
  }
  const said = done && ready && draft === null
  return (
    <button
      className={cn(
        'mt-2.5 flex h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[11px] text-sm font-semibold transition-[transform,background-color] active:translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:cursor-default disabled:text-muted-foreground',
        said ? 'bg-solid text-solid-foreground' : 'bg-raised',
      )}
      disabled={elsewhere}
      onClick={put}
      type="button"
    >
      {said && (
        <Check aria-hidden className="read-pop size-4" strokeWidth={2.5} />
      )}
      {t(
        elsewhere
          ? 'marketRead.positionSize.otherTicket'
          : said
            ? 'marketRead.positionSize.inTicket'
            : 'marketRead.positionSize.putInTicket',
      )}
    </button>
  )
}

/** One step of a line: the last of the four digits a price is written with. */
function stepOf(price: number): number {
  return price > 0 ? 10 ** (Math.floor(Math.log10(price)) - 3) : 1
}

function readAmount(value: number, digits?: number): string {
  const most = digits ?? (value >= 1000 ? 0 : value >= 1 ? 2 : 6)
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits ?? 0,
    maximumFractionDigits: most,
  })
}

function readUnits(units: number): string {
  return units.toLocaleString('en-US', { maximumSignificantDigits: 4 })
}
