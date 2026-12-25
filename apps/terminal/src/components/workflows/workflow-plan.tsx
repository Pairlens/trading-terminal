// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same plan again, on the price.
 *
 * Left of the middle is what the market did in the last hours, right of it is
 * what the workflow does once you run it. The levels are the steps: dragging
 * one here changes the number on the canvas, and the other way round. A plan
 * without a price in it has nothing to put on a chart, so it is drawn in time
 * instead.
 *
 * What it says is `readPlan`'s reading of the steps, which follows the engine.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { PLAN_HOURS, usePlanOrder } from './plan-context'
import type { ReactNode } from 'react'
import type {
  Plan,
  PlanLevel,
  PlanSide,
  PlanWarning,
} from '@/lib/workflows/plan'
import { StepTile } from '@/components/builders/step-kinds'
import { useScrub } from '@/components/chrome/use-scrub'
import { useFlowActions, useFlowState } from '@/components/flow/flow-editor'
import { NodeFigure, NodeWord, useNodeData } from '@/components/flow/flow-node'
import { PairWord } from '@/components/pair-picker/pair-word'
import { MarketPicker } from '@/components/terminal/market-picker'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useMarketData } from '@/lib/market-data-provider'
import { quoteMoney, quoteOf } from '@/lib/bots/quote-money'
import { formatTokenPrice } from '@/lib/format-price'
import { stepCompatReason, stepTypeLabelById } from '@/lib/registry-labels'
import { readPlan, waitMs } from '@/lib/workflows/plan'
import { spreadTags } from '@/lib/workflows/spread-tags'
import { readNumber } from '@/lib/read-number'
import { priceStep } from '@/lib/workflows/step-modes'
import { percentText, spanMark, stepSummary } from '@/lib/workflows/step-text'
import { venueRefusal } from '@/lib/workflows/venue-refusal'

/** Where the candles end and the plan begins, in percent of the width. */
const FILL = 52
/** Room a tag needs, top to top. */
const TAG = 33

export function WorkflowPlan({ className }: { className?: string }) {
  const { t } = useTranslation()
  const order = usePlanOrder()
  const { steps, edges } = useFlowState()
  const { rules, add, insert } = useFlowActions()
  if (!order) throw new Error('WorkflowPlan needs a PlanProvider')
  const { entry, side, value, pair } = order

  // Without a price every percent still has its place: count from a hundred.
  const plan = useMemo(
    () => readPlan({ steps, edges, side, entry: entry || 100, value }),
    [steps, edges, side, entry, value],
  )
  const priced = plan.levels.length > 0
  const quote = quoteOf(pair)
  const root = steps.find((step) => rules.isRoot(step))?.id
  const bare = steps.length < 2
  /** What a stop would close: a limit order may not have filled. */
  const bought = plan.entries.find((one) => !one.rests)?.stepId

  /** Puts the missing order between the ticket and the exits it is for. */
  const addEntry = () => {
    if (!root) return
    const reaches = (from: string) => {
      const seen = new Set([from])
      for (const id of seen)
        for (const edge of edges) if (edge.source === id) seen.add(edge.target)
      return plan.missing.some((id) => seen.has(id))
    }
    insert('market-order', { after: root, before: reaches })
  }

  return (
    <aside
      aria-label={t('workflows.plan.title')}
      className={cn(
        'flex min-h-0 flex-col pt-[18px] pb-4 select-none',
        className,
      )}
    >
      <h2 className="px-[18px] font-display text-[23px] leading-none font-semibold tracking-[-0.045em]">
        {priced ? t('workflows.plan.onChart') : t('workflows.plan.inTime')}
      </h2>
      {priced ? (
        <Example />
      ) : (
        <p className="mt-1.5 px-[18px] text-[13.5px] leading-[1.4] text-pretty text-muted-foreground">
          {bare ? t('workflows.plan.empty') : t('workflows.plan.noPrice')}
        </p>
      )}

      {priced ? <PlanChart plan={plan} /> : <PlanTimeline plan={plan} />}

      {priced && plan.loose.length > 0 ? (
        <div className="px-[18px] pb-3.5">
          <h3 className="mb-[7px] text-[13px] leading-none text-muted-foreground">
            {t('workflows.plan.offChart')}
          </h3>
          <ul className="flex flex-wrap gap-[5px]">
            {plan.loose.map((id) => {
              const step = steps.find((one) => one.id === id)
              if (!step) return null
              const name = stepTypeLabelById(
                t,
                'workflows',
                step.type,
                rules.define(step.type)?.label,
              )
              const detail = stepSummary(t, step)
              return (
                <li
                  key={id}
                  className="flex h-8 max-w-full items-center gap-[7px] rounded-[9px] bg-raised pr-[11px] pl-1 text-[13px] font-semibold"
                >
                  <StepTile
                    type={step.type}
                    definition={rules.define(step.type)}
                    size="sm"
                    className="size-6 rounded-md"
                  />
                  <span className="truncate">
                    {name} {detail}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      <div className="grid shrink-0 gap-[9px] px-[18px]">
        <Money plan={plan} quote={quote} />
        {plan.average !== null && entry > 0 ? (
          <Line label={t('workflows.plan.average')}>
            {formatTokenPrice(plan.average)}
          </Line>
        ) : null}
        {plan.stall ? (
          <p className="text-[14.5px] leading-[1.42] text-pretty">
            {t(
              plan.stall.level.move < 0
                ? 'workflows.plan.stallDown'
                : 'workflows.plan.stallUp',
              {
                after: spanMark(plan.stall.after),
                move: percentText(Math.abs(plan.stall.level.move), false),
                share: percentText(plan.stall.moment.share * 100, false),
              },
            )}
          </p>
        ) : null}
        {plan.warning && !bare ? (
          <div className="grid gap-2.5 rounded-[13px] bg-solid px-[15px] pt-3.5 pb-[15px] text-[13.5px] leading-[1.38] font-medium text-solid-foreground">
            <p className="text-pretty">
              <Warning warning={plan.warning} side={side} />
            </p>
            {plan.warning.kind === 'entry' ? (
              <Button
                size="lg"
                className="bg-(--section) text-ink hover:bg-(--section) hover:brightness-110"
                onClick={addEntry}
              >
                {t('workflows.plan.addEntry')}
              </Button>
            ) : plan.warning.kind !== 'partial' && bought ? (
              <Button
                size="lg"
                className="bg-down-fill text-money-ink hover:bg-down-fill hover:brightness-110"
                onClick={() => add('stop-loss', { from: bought })}
              >
                {t('workflows.plan.addStop')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </aside>
  )
}

/** The order it is drawn for, in a sentence whose words can be changed. */
function Example() {
  const { t } = useTranslation()
  const order = usePlanOrder()
  const { markets } = useAvailableMarkets()
  if (!order) return null
  const { market, pair, side, value, entry, state } = order
  const quote = quoteOf(pair)
  const venue = markets.find((one) => one.value === market)?.label ?? market
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 px-[18px]">
        <PairWord
          market={market}
          venue={venue}
          pair={pair}
          chip={
            <>
              <PairAvatar
                base={pair.split('-')[0]}
                size="sm"
                className="size-[18px] text-[8px]"
              />
              {pair}
            </>
          }
          onChange={(next) => order.set({ pair: next })}
        />
        <MarketPicker
          market={market}
          marketOptions={markets}
          onMarketChange={(next) => next && order.set({ market: next })}
          className="bg-well"
          aria-label={t('workflows.plan.venue')}
        />
      </div>
      <div className="mt-2 px-[18px] text-[13.5px] leading-[1.6] text-pretty text-muted-foreground">
        <Trans
          i18nKey={
            entry > 0
              ? 'workflows.plan.sentence'
              : 'workflows.plan.sentenceBare'
          }
          values={{ hours: PLAN_HOURS }}
          components={{
            side: (
              <NodeWord<PlanSide>
                label={t('workflows.steps.sideLabel')}
                value={side}
                options={[
                  { value: 'buy', label: t('workflows.plan.buy') },
                  { value: 'sell', label: t('workflows.plan.sell') },
                ]}
                onChange={(next) => order.set({ side: next })}
                className="ml-0 bg-well align-middle text-foreground"
              />
            ),
            amount: (
              <NodeFigure
                label={t('workflows.plan.amount')}
                value={value}
                text={quoteMoney(value, quote, { whole: true })}
                read={readNumber}
                min={priceStep(value)}
                typedMin={0.0001}
                step={priceStep(value)}
                onChange={(next) => order.set({ value: next })}
                className="bg-well align-middle text-foreground"
              />
            ),
          }}
        />
      </div>
      <Refusal />
      {state === 'failed' ? (
        <p className="mt-2 px-[18px] text-[13px] leading-[1.4] text-pretty text-caution">
          {t('workflows.plan.noCandles', { pair, venue })}{' '}
          <button
            type="button"
            onClick={order.retry}
            className="cursor-pointer rounded font-semibold underline underline-offset-2 outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('common.retry')}
          </button>
        </p>
      ) : null}
    </>
  )
}

/** Under the exchange: that it would not run this plan, and why. */
function Refusal() {
  const { t } = useTranslation()
  const order = usePlanOrder()
  const { steps } = useFlowState()
  const { availableMarkets } = useMarketData()
  const venue = availableMarkets.find((one) => one.marketId === order?.market)
  const refusal = useMemo(
    () => (venue ? venueRefusal({ steps }, venue) : null),
    [steps, venue],
  )
  if (!venue || !refusal) return null
  const name = venue.displayName
  return (
    <div
      role="status"
      className="mt-2 px-[18px] text-[13px] leading-[1.4] text-pretty text-caution"
    >
      {refusal.kind === 'limit-price' ? (
        t('terminal.trade.workflowNeedsLimit', { venue: name })
      ) : (
        <>
          <b className="font-semibold">
            {t('terminal.trade.notSupportedOn', { venue: name })}
          </b>
          <ul className="mt-0.5 grid gap-0.5">
            {refusal.steps.map(({ type, label, reason }) => (
              <li key={type}>
                {stepTypeLabelById(t, 'workflows', type, label)}
                {': '}
                {stepCompatReason(t, 'workflows', type, reason)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function Warning({ warning, side }: { warning: PlanWarning; side: PlanSide }) {
  const { t } = useTranslation()
  if (warning.kind === 'entry')
    return (
      <>
        <b className="font-bold">{t('workflows.plan.noEntry')}</b>{' '}
        {t('workflows.plan.warn.entry')}
      </>
    )
  // A sell loses money when the price goes the other way.
  const way = side === 'buy' ? 'falls' : 'rises'
  const text =
    warning.kind === 'timed'
      ? t(`workflows.plan.warn.timed.${way}`, {
          after: spanMark(warning.after),
        })
      : warning.kind === 'partial'
        ? t(`workflows.plan.warn.partial.${way}`, {
            covered: percentText(warning.covered * 100, false),
          })
        : t(`workflows.plan.warn.${warning.kind}.${way}`)
  return (
    <>
      <b className="font-bold">
        {warning.kind === 'partial'
          ? t('workflows.plan.partStop')
          : t('workflows.plan.noStop')}
      </b>{' '}
      {text}
    </>
  )
}

// ── What it comes to ─────────────────────────────────────────────────

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2.5 text-[13.5px] leading-tight">
      <span className="min-w-0 text-balance">{label}</span>
      <b className="font-display text-2xl leading-none font-semibold tracking-[-0.045em]">
        {children}
      </b>
    </div>
  )
}

function Money({ plan, quote }: { plan: Plan; quote: string }) {
  const { t } = useTranslation()
  const { gain, loss, ratio } = plan
  if (gain === null && loss === null) return null
  const most = Math.max(Math.abs(gain ?? 0), Math.abs(loss ?? 0), 1e-9)
  const row = (label: string, amount: number) => (
    <div>
      <Line label={label}>
        <span className={amount < 0 ? 'text-down' : 'text-up'}>
          {quoteMoney(amount, quote, { signed: true, whole: true })}
        </span>
      </Line>
      <div className="mt-[5px] h-3 rounded bg-key">
        <div
          className={cn(
            'h-full min-w-1 rounded',
            amount < 0 ? 'bg-down-fill' : 'bg-up-fill',
          )}
          style={{ width: `${(Math.abs(amount) / most) * 100}%` }}
        />
      </div>
    </div>
  )
  return (
    <>
      {gain !== null ? row(t('workflows.plan.gain'), gain) : null}
      {loss !== null ? row(t('workflows.plan.loss'), loss) : null}
      <p className="text-[13.5px] text-muted-foreground">
        {ratio !== null
          ? t('workflows.plan.ratio', {
              one: quoteMoney(1, quote, { whole: true }).replace(/[.,]00$/, ''),
              more: quoteMoney(ratio, quote),
            })
          : null}{' '}
        {t('workflows.plan.beforeFees')}
      </p>
    </>
  )
}

// ── On the price ─────────────────────────────────────────────────────

const shareText = (share: number) =>
  percentText(Math.round(share * 1000) / 10, false)

const TONE = {
  profit: {
    zone: 'bg-up-wash',
    rule: 'bg-up-fill',
    tag: 'bg-up-fill text-money-ink',
  },
  loss: {
    zone: 'bg-down-wash',
    rule: 'bg-down-fill',
    tag: 'bg-down-fill text-money-ink',
  },
  add: {
    zone: 'bg-(--section)/20',
    rule: 'bg-(--section)',
    tag: 'bg-(--section) text-ink',
  },
  check: { zone: '', rule: 'bg-solid', tag: 'bg-solid text-solid-foreground' },
} as const

type Range = { low: number; high: number }

function PlanChart({ plan }: { plan: Plan }) {
  const order = usePlanOrder()
  const frame = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  // Under the hand the scale stands still, or the level would run away.
  const [held, setHeld] = useState<Range | null>(null)
  const { candles = [], entry = 0, state } = order ?? {}

  useLayoutEffect(() => {
    const element = frame.current
    if (!element) return
    const watch = new ResizeObserver(() => setHeight(element.clientHeight))
    watch.observe(element)
    setHeight(element.clientHeight)
    return () => watch.disconnect()
  }, [])

  const bars = useMemo(() => {
    const move = (price: number) => (price / entry - 1) * 100
    return entry > 0
      ? candles.map((bar) => ({
          open: move(bar.open),
          high: move(bar.high),
          low: move(bar.low),
          close: move(bar.close),
        }))
      : []
  }, [candles, entry])

  const { levels, stall, opening } = plan
  const range = useMemo<Range>(() => {
    if (held) return held
    const moves = levels.map((level) => level.move)
    const low = Math.min(0, ...bars.map((bar) => bar.low), ...moves)
    const high = Math.max(0, ...bars.map((bar) => bar.high), ...moves)
    const pad = Math.max((high - low) * 0.06, 0.15)
    return { low: low - pad, high: high + pad }
  }, [bars, held, levels])
  const span = range.high - range.low
  const y = (move: number) => ((range.high - move) / span) * 100

  const wicks: Array<string> = []
  const ups: Array<string> = []
  const downs: Array<string> = []
  const wide = 100 / Math.max(1, bars.length)
  bars.forEach((bar, index) => {
    const left = (index + 0.16) * wide
    const top = y(Math.max(bar.open, bar.close))
    const tall = Math.max(0.35, Math.abs(y(bar.open) - y(bar.close)))
    ;(bar.close >= bar.open ? ups : downs).push(
      `M${left} ${top}h${0.68 * wide}v${tall}h-${0.68 * wide}z`,
    )
    wicks.push(`M${left + 0.34 * wide} ${y(bar.high)}V${y(bar.low)}`)
  })

  /** From the price to the furthest level of a kind that is sure to run. */
  const zone = (kind: 'profit' | 'loss' | 'add') => {
    const far = levels
      .filter((level) => level.kind === kind && level.checks.length === 0)
      .reduce(
        (most, one) => (Math.abs(one.move) > Math.abs(most) ? one.move : most),
        0,
      )
    return far === 0 ? null : (
      <i
        key={kind}
        className={cn('absolute right-0', TONE[kind].zone)}
        style={{
          left: `${FILL}%`,
          top: `${y(Math.max(far, 0))}%`,
          height: `${Math.abs(y(far) - y(0))}%`,
        }}
      />
    )
  }

  const spots = spreadTags(
    [0, ...levels.map((level) => level.move)].map(
      (at) => (y(at) / 100) * height,
    ),
    TAG,
    height,
  )
  const from = stall ? FILL + 9 : FILL

  return (
    <div
      ref={frame}
      className="relative my-3.5 min-h-40 flex-1 overflow-hidden"
      onPointerDownCapture={() => setHeld(range)}
      onPointerUp={() => setHeld(null)}
      onPointerCancel={() => setHeld(null)}
      onLostPointerCapture={() => setHeld(null)}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden
        className={cn(
          'absolute top-0 left-0 h-full w-1/2 overflow-visible transition-opacity duration-300',
          state === 'loading' && 'opacity-0',
        )}
      >
        <path
          d={wicks.join('')}
          fill="none"
          stroke="var(--lip)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        <path d={ups.join('')} fill="var(--up-fill)" />
        <path d={downs.join('')} fill="var(--down-fill)" />
      </svg>

      {stall ? (
        <>
          <i
            className={cn('absolute right-0', TONE.loss.zone)}
            style={{
              left: `${from}%`,
              ...(stall.level.move < 0
                ? { top: `${y(stall.level.move)}%`, bottom: 0 }
                : { top: 0, bottom: `${100 - y(stall.level.move)}%` }),
            }}
          />
          <i
            className="absolute inset-y-0 w-[3px] bg-solid"
            style={{ left: `${from}%` }}
          />
          <span
            className="absolute bottom-1.5 pl-2 font-mono text-xs font-medium"
            style={{ left: `calc(${from}% + 3px)` }}
          >
            {spanMark(stall.after)}
          </span>
        </>
      ) : null}
      {zone('profit')}
      {zone('loss')}
      {zone('add')}
      {levels.map((level) => (
        <i
          key={level.stepId}
          className={cn(
            'absolute right-0 h-[3px] -translate-y-1/2',
            TONE[toneOf(level, plan)].rule,
            level.checks.length > 0 && 'opacity-50',
          )}
          style={{
            left: `${level === stall?.level ? from : FILL}%`,
            top: `${y(level.move)}%`,
          }}
        />
      ))}

      <i
        className="absolute inset-x-0 h-0.5 -translate-y-1/2 bg-solid"
        style={{ top: `${y(0)}%` }}
      />
      <span
        className="absolute right-2.5 flex h-[30px] -translate-y-1/2 items-center gap-[7px] rounded-chip bg-solid px-[11px] text-[13px] font-semibold whitespace-nowrap text-solid-foreground"
        style={{ top: spots[0] }}
      >
        <Opening opening={opening} entry={entry} />
      </span>
      {levels.map((level, index) => (
        <LevelTag
          key={level.stepId}
          level={level}
          tone={TONE[toneOf(level, plan)].tag}
          share={level === stall?.level ? stall.moment.share : level.share}
          top={spots[index + 1]}
          entry={entry}
          percentPixels={height / span}
        />
      ))}
    </div>
  )
}

/** What happens at the price itself: it buys there, or it only starts there. */
function Opening({
  opening,
  entry,
}: {
  opening: Plan['opening']
  entry: number
}) {
  const { t } = useTranslation()
  const price = formatTokenPrice(entry)
  const small = 'font-mono text-xs font-medium opacity-80'
  if (!opening)
    return (
      <>
        {t('workflows.plan.priceNow')}
        {entry > 0 ? <span className={small}>{price}</span> : null}
      </>
    )
  const buys = opening.side === 'buy'
  return (
    <>
      {entry > 0
        ? t(buys ? 'workflows.plan.youBuyAt' : 'workflows.plan.youSellAt', {
            price,
          })
        : t(buys ? 'workflows.plan.youBuy' : 'workflows.plan.youSell')}
      {Math.abs(opening.share - 1) > 0.0005 ? (
        <span className={small}>{shareText(opening.share)}</span>
      ) : null}
    </>
  )
}

/** The check a losing trade is closed on reads as the loss it is. */
const toneOf = (level: PlanLevel, plan: Plan) =>
  level === plan.stall?.level ? 'loss' : level.kind

function LevelTag({
  level,
  tone,
  share,
  top,
  entry,
  percentPixels,
}: {
  level: PlanLevel
  tone: string
  share: number
  top: number
  /** 0 when there is no price to show next to the percent. */
  entry: number
  percentPixels: number
}) {
  const { t } = useTranslation()
  const { rules } = useFlowActions()
  const { steps } = useFlowState()
  const { onStart, write } = useNodeData(level.stepId)
  const { key, unit, sign } = level.edit
  const step = steps.find((one) => one.id === level.stepId)

  const percent = unit === 'percent'
  const grain = percent ? 0.5 : priceStep(level.price) / 10
  // An exit lies on its own side of the fill. An order and a check may cross.
  const oneSided = key === 'triggerValue' && percent
  const value = percent
    ? level.move
    : unit === 'price'
      ? level.price
      : level.price - entry
  const { typing, handle, field } = useScrub({
    label: step
      ? stepTypeLabelById(
          t,
          rules.scope,
          step.type,
          rules.define(step.type)?.label,
        )
      : '',
    value,
    text: percent ? percentText(level.move) : formatTokenPrice(level.price),
    read: (typed) => {
      const next = readNumber(typed)
      if (next === null) return null
      if (oneSided) return Math.abs(next) * sign
      // The tag shows the price, so a price is what gets typed.
      return unit === 'distance' ? next - entry : next
    },
    step: grain,
    min: oneSided ? (sign > 0 ? 0.5 : -95) : percent ? -50 : undefined,
    max: oneSided ? (sign > 0 ? 100 : -0.5) : percent ? 50 : undefined,
    soft: true,
    axis: 'y',
    pixels: percent
      ? grain * percentPixels
      : (grain / Math.max(entry, 1e-12)) * 100 * percentPixels,
    onStart,
    onChange: (next) => {
      if (oneSided) write({ [key]: Math.max(0.01, Math.abs(next)) })
      // Zero percent is no move at all: step over it.
      else if (key === 'value' && percent && next === 0)
        write({ [key]: value > 0 ? -0.5 : 0.5 })
      else write({ [key]: unit === 'price' ? Math.max(grain, next) : next })
    },
  })
  const size = shareText(share)
  const move = percentText(Math.round(level.move * 10) / 10)
  return (
    <div
      {...handle}
      title={t('flow.dragToChange')}
      className={cn(
        'absolute right-2.5 z-[2] flex h-[30px] -translate-y-1/2 cursor-ns-resize touch-none items-center gap-[7px] rounded-chip px-[11px] text-[13px] font-semibold whitespace-nowrap outline-hidden hover:brightness-108 focus-visible:ring-2 focus-visible:ring-ring',
        tone,
      )}
      style={{ top }}
    >
      {typing ? (
        <input {...field} className="w-20 bg-transparent outline-hidden" />
      ) : (
        <>
          <span>
            {level.kind === 'check' && share === 0
              ? t('workflows.plan.checks', { move })
              : t(
                  level.act === 'buy'
                    ? 'workflows.plan.buys'
                    : 'workflows.plan.sells',
                  { move, share: size },
                )}
          </span>
          {level.after > 0 && level.kind !== 'check' ? (
            <span className="font-mono text-xs font-medium opacity-80">
              {t('workflows.plan.after', { time: spanMark(level.after) })}
            </span>
          ) : null}
          {entry > 0 ? (
            <span className="font-mono text-xs font-medium opacity-80">
              {formatTokenPrice(level.price)}
            </span>
          ) : null}
        </>
      )}
    </div>
  )
}

// ── In time ──────────────────────────────────────────────────────────

function PlanTimeline({ plan }: { plan: Plan }) {
  const { t } = useTranslation()
  const { steps } = useFlowState()
  const waits = plan.timeline.filter((row) => row.kind === 'wait').length
  const block =
    'flex items-end justify-between gap-2.5 rounded-[13px] px-[15px] pt-3 pb-[13px] text-sm leading-[1.3] font-semibold plan-block'
  let before = 0
  return (
    <div className="mx-[18px] mt-4 mb-3.5 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto [scrollbar-width:none]">
      <div className={cn(block, 'bg-(--section) text-ink')}>
        {plan.opening
          ? t(
              plan.opening.side === 'buy'
                ? 'workflows.plan.buysThen'
                : 'workflows.plan.sellsThen',
              { share: shareText(plan.opening.share) },
            )
          : t('workflows.plan.starts')}
      </div>
      {plan.timeline.map((row, index) => {
        if (row.kind === 'wait') {
          const length = row.after - before
          before = row.after
          const step = steps.find((one) => one.id === row.stepId)
          return (
            <Wait
              key={`wait-${index}`}
              length={length}
              stepId={step ? step.id : null}
              big={waits === 1}
              className={block}
            />
          )
        }
        const { moment } = row
        const share = shareText(moment.share)
        return (
          <div
            key={moment.stepId}
            className={cn(block, 'bg-raised', waits > 0 && 'plan-act')}
          >
            <span>
              {t(
                moment.act === 'buy'
                  ? 'workflows.plan.buysThen'
                  : 'workflows.plan.sellsThen',
                { share },
              )}
            </span>
            <span className="text-right text-[13px] font-medium text-muted-foreground">
              {t('workflows.plan.whateverPrice')}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** Nothing happens for this long. Drag it to make that longer. */
function Wait({
  length,
  stepId,
  big,
  className,
}: {
  length: number
  stepId: string | null
  big: boolean
  className: string
}) {
  const { t } = useTranslation()
  const { steps } = useFlowState()
  const { onStart, write } = useNodeData(stepId ?? '')
  const data = steps.find((step) => step.id === stepId)?.data
  const duration = typeof data?.duration === 'number' ? data.duration : 0
  // Two waits side by side share a stretch: neither is all of it.
  const whole = data !== undefined && waitMs(data) === length
  const { typing, handle, field } = useScrub({
    label: t('workflows.steps.wait.durationLabel'),
    value: duration,
    text: String(duration),
    read: readNumber,
    min: 1,
    max: 240,
    step: 1,
    pixels: 6,
    soft: true,
    fixed: !whole,
    onStart,
    onChange: (next) => write({ duration: next }),
  })
  // The bar fills like the wait it stands for; it starts over when it changes.
  const [turn, setTurn] = useState(0)
  useEffect(() => setTurn((count) => count + 1), [length])
  const size = big ? 'text-[92px] leading-[0.78]' : 'text-[44px] leading-[0.82]'
  return (
    <div
      {...(whole ? handle : {})}
      title={whole ? t('flow.dragToChange') : undefined}
      className={cn(
        className,
        'relative min-h-16 flex-1 overflow-hidden bg-raised outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        whole && 'cursor-ew-resize touch-none',
      )}
    >
      <i key={turn} aria-hidden className="plan-wait absolute inset-0 bg-lip" />
      {typing ? (
        <input
          {...field}
          className={cn(
            'relative w-40 bg-transparent font-display font-bold tracking-[-0.07em] outline-hidden',
            size,
          )}
        />
      ) : (
        <b
          className={cn(
            'relative -ml-1 font-display font-bold tracking-[-0.07em] tabular-nums',
            size,
          )}
        >
          {spanMark(length)}
        </b>
      )}
      <span className="relative pb-[3px] text-[13px] font-medium">
        {t('workflows.plan.nothing')}
      </span>
    </div>
  )
}
