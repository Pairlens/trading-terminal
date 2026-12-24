// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A strategy replayed on real candles, and the numbers it was replayed with.
 *
 * The figures are net of fees and slippage and filled at the next candle's
 * open. Buying and holding over the same candles stands next to the result, so
 * a strategy always has something to beat. Drag a number on the right and all
 * of it is worked out again.
 */
import { useState } from 'react'
import { Bot } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { EXIT_REASONS, EquityPicture } from './equity-picture'
import { ExitTiles, InputTiles, shareText } from './knob-tiles'
import { ScriptError } from './script-error'

import type { ReactNode } from 'react'
import type { PreviewRun } from './indicator-preview'
import type { PreviewParams } from './preview-params'
import type { RunError } from './use-script-run'
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import type { BacktestResult } from '@/lib/indicators/backtest'
import type { KnobValue, ScriptKnobs } from '@/lib/indicators/script-knobs'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { quoteMoney, quoteOf } from '@/lib/bots/quote-money'
import { formatMove, moveClass } from '@/lib/format-move'
import { formatTokenPrice } from '@/lib/format-price'
import { shortMoment } from '@/lib/format-time'
import { strategyWithKnobs } from '@/lib/indicators/script-knobs'

const CARD = 'rounded-board bg-card'

export function BacktestView({
  name,
  chips,
  run,
  meta,
  result,
  error,
  loading,
  knobs,
  params,
  changed,
  onKnob,
  onTry,
  onDragged,
  onReset,
  onDeploy,
  onOpenCode,
}: {
  name: string
  chips: ReactNode
  run: PreviewRun | null
  meta: CustomIndicatorMeta
  result: BacktestResult | null
  error: RunError | null
  /** What is being waited for, before there is a first result. */
  loading: string | null
  knobs: ScriptKnobs
  params: PreviewParams
  /** Some number is not the one that was saved. */
  changed: boolean
  onKnob: (id: string, value: KnobValue) => void
  onTry: (key: string, value: KnobValue) => void
  onDragged: () => void
  onReset: () => void
  onDeploy: () => void
  onOpenCode: () => void
}) {
  const { t } = useTranslation()
  const [view, setView] = useState<'numbers' | 'trades'>('numbers')
  const { strategy } = meta
  if (!strategy) return null
  const quote = run ? quoteOf(run.target.pair) : ''
  const tested = !error && run && result ? { run, result } : null

  return (
    <div className="@container flex min-w-0 flex-1 overflow-hidden rounded-board">
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 overflow-y-auto [scrollbar-width:none] @min-[860px]:flex-row @min-[860px]:overflow-hidden">
        <div className="flex min-w-0 flex-col gap-2.5 @min-[860px]:flex-1 @min-[860px]:overflow-y-auto @min-[860px]:[scrollbar-width:none]">
          <section
            className={cn(
              CARD,
              'grid shrink-0 items-center gap-x-[34px] gap-y-4 px-6 py-5 @min-[1080px]:grid-cols-[auto_minmax(0,1fr)]',
            )}
          >
            <div className="min-w-0">
              <h1 className="truncate pb-1 font-display text-[34px] leading-none font-bold tracking-[-0.055em]">
                {name}
              </h1>
              <div className="mt-[9px]">{chips}</div>
            </div>
            {tested ? <Race result={tested.result} quote={quote} /> : null}
          </section>

          <section
            className={cn(
              CARD,
              'flex min-h-[340px] flex-1 flex-col overflow-hidden',
            )}
          >
            {error ? (
              <div className="flex min-h-0 flex-1 flex-col pt-3">
                <ScriptError
                  error={error}
                  action={
                    <Button variant="secondary" size="sm" onClick={onOpenCode}>
                      {t('indicatorsPage.fixInCode')}
                    </Button>
                  }
                />
              </div>
            ) : tested ? (
              tested.result.trades.length === 0 ? (
                <Quiet
                  title={t('indicatorsPage.backtestEmpty')}
                  text={t('indicatorsPage.backtestEmptyHint')}
                />
              ) : (
                <EquityPicture
                  bars={tested.run.bars}
                  result={tested.result}
                  spec={strategyWithKnobs(strategy, knobs)}
                  quote={quote}
                />
              )
            ) : run ? (
              <Quiet
                title={t('indicatorsPage.noSignals')}
                text={t('indicatorsPage.noSignalsHint')}
              />
            ) : loading ? (
              <p
                role="status"
                className="m-auto flex items-center gap-2.5 text-sm text-muted-foreground"
              >
                <Spinner className="size-4" />
                {loading}
              </p>
            ) : (
              <Quiet title={t('indicatorsPage.backtestWaiting')} />
            )}
          </section>

          {tested && tested.result.trades.length > 0 ? (
            <section className={cn(CARD, 'shrink-0 px-6 pt-3 pb-[19px]')}>
              <div
                role="group"
                aria-label={t('indicatorsPage.views')}
                className="-ml-2.5 flex gap-0.5"
              >
                {(
                  [
                    ['numbers', t('indicatorsPage.numbers')],
                    ['trades', t('indicatorsPage.backtestTradeLog')],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={view === id}
                    onClick={() => setView(id)}
                    className={cn(PICK, view === id && PICK_ON)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {view === 'numbers' ? (
                <Numbers result={tested.result} quote={quote} />
              ) : (
                <TradeLog result={tested.result} quote={quote} />
              )}
            </section>
          ) : null}
        </div>

        <aside
          className={cn(
            CARD,
            'flex shrink-0 flex-col px-3.5 pt-[18px] pb-4 @min-[860px]:w-[262px] @min-[860px]:overflow-y-auto @min-[860px]:[scrollbar-width:none]',
          )}
        >
          {meta.inputs.length > 0 ? (
            <>
              <KnobTitle>{t('indicatorsPage.metaInputs')}</KnobTitle>
              <InputTiles
                meta={meta}
                knobs={knobs}
                params={params}
                small
                className="mt-[11px] mb-5 grid-cols-2 *:last:odd:col-span-2"
                onKnob={onKnob}
                onTry={onTry}
                onDragged={onDragged}
              />
            </>
          ) : null}
          <KnobTitle>{t('indicatorsPage.exitsAndSize')}</KnobTitle>
          <ExitTiles
            meta={{ ...meta, strategy }}
            knobs={knobs}
            className="mt-[11px]"
            onKnob={onKnob}
            onDragged={onDragged}
          />
          <p className="mx-1 mt-3.5 mb-4 text-[13px] leading-[1.42] text-pretty text-muted-foreground">
            {t('indicatorsPage.dragNote', {
              count: run?.bars.length ?? 0,
            })}
            {[...knobs.fixed].some((id) => id.startsWith('strategy:'))
              ? ` ${t('indicatorsPage.fixedNote')}`
              : null}
          </p>
          <div className="mt-auto grid gap-2">
            <Button
              variant="secondary"
              className="h-11 w-full rounded-xl text-[15px]"
              disabled={!changed}
              onClick={onReset}
            >
              {t('indicatorsPage.paramsReset')}
            </Button>
            <Button
              className="h-11 w-full gap-2 rounded-xl text-[15px]"
              onClick={onDeploy}
            >
              <Bot className="size-[18px]" strokeWidth={2.25} />
              {t('indicatorsPage.deployAsBot')}
            </Button>
          </div>
        </aside>
      </div>
    </div>
  )
}

function KnobTitle({ children }: { children: string }) {
  return (
    <h2 className="px-1 font-display text-[19px] leading-none font-semibold tracking-[-0.04em]">
      {children}
    </h2>
  )
}

function Quiet({ title, text }: { title: string; text?: string }) {
  return (
    <div className="m-auto max-w-[44ch] px-6 py-10 text-center">
      <p className="text-[15px] font-semibold text-balance">{title}</p>
      {text ? (
        <p className="mt-1.5 text-[13px] leading-[1.45] text-balance text-muted-foreground">
          {text}
        </p>
      ) : null}
    </div>
  )
}

/**
 * The result against buying and holding, on one scale with zero where the
 * numbers put it.
 */
function Race({ result, quote }: { result: BacktestResult; quote: string }) {
  const { t } = useTranslation()
  const { stats } = result
  const net = stats.netProfitPercent * 100
  const hold = stats.buyHoldPercent * 100
  const most = Math.max(Math.abs(net), Math.abs(hold), 1e-6)
  const below = Math.max(0, -Math.min(net, hold)) / most
  const above = Math.max(0, Math.max(net, hold)) / most
  const lane = 100 / (below + above || 1)
  const zero = below * lane
  const bar = (value: number) => {
    const width = (Math.abs(value) / most) * lane
    return { left: `${value < 0 ? zero - width : zero}%`, width: `${width}%` }
  }
  return (
    <div className="grid min-w-0 grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-[7px] text-[13.5px] font-medium">
      <span>
        {t('indicatorsPage.backtestNetProfit')}
        <span className="block font-normal text-muted-foreground tabular-nums">
          {quoteMoney(stats.netProfit, quote, { signed: true, whole: true })}
        </span>
      </span>
      <b
        className={cn(
          'min-w-[4.1ch] text-right font-display text-[44px] leading-none font-bold tracking-[-0.065em] whitespace-nowrap tabular-nums',
          moveClass(net),
        )}
      >
        {formatMove(net)}
      </b>
      <span aria-hidden className="relative h-[50px]">
        <i
          className={cn(
            'absolute inset-y-0 min-w-1 rounded-pick transition-[left,width] duration-100',
            net < 0 ? 'bg-down-fill' : 'bg-up-fill',
          )}
          style={bar(net)}
        />
      </span>
      <span className="text-muted-foreground">
        {t('indicatorsPage.backtestBuyHold')}
      </span>
      <b className="text-right font-display text-2xl leading-none font-bold tracking-[-0.05em] whitespace-nowrap text-muted-foreground tabular-nums">
        {formatMove(hold)}
      </b>
      <span aria-hidden className="relative h-7">
        <i
          className="absolute inset-y-0 min-w-1 rounded-pick bg-key transition-[left,width] duration-100"
          style={bar(hold)}
        />
      </span>
    </div>
  )
}

function Numbers({ result, quote }: { result: BacktestResult; quote: string }) {
  const { t } = useTranslation()
  const { stats, trades } = result
  const open = trades.length - stats.totalTrades
  // Of everything won and lost, the part that was won.
  const factor = stats.profitFactor
  const won = Number.isFinite(factor) ? factor / (1 + factor) : 1
  const cells: Array<{
    label: string
    value: string
    under?: string
    share?: number
    fill?: string
  }> = [
    {
      label: t('indicatorsPage.backtestWinRate'),
      value: shareText(Number(stats.winRate.toFixed(3))),
      share: stats.winRate,
      fill: 'bg-up-fill',
    },
    {
      label: t('indicatorsPage.backtestProfitFactor'),
      value: Number.isFinite(factor) ? factor.toFixed(2) : '∞',
      share: won,
      fill: 'bg-up-fill',
    },
    {
      label: t('indicatorsPage.backtestMaxDrawdown'),
      value: formatMove(-stats.maxDrawdownPercent * 100),
      share: stats.maxDrawdownPercent,
      fill: 'bg-down-fill',
    },
    {
      label: t('indicatorsPage.backtestTimeInMarket'),
      value: shareText(Number(stats.timeInMarket.toFixed(3))),
      share: stats.timeInMarket,
      fill: 'bg-foreground',
    },
    {
      label: t('indicatorsPage.backtestTrades'),
      value:
        open > 0
          ? t('indicatorsPage.tradesOpen', { closed: stats.totalTrades, open })
          : String(stats.totalTrades),
      under: t('indicatorsPage.wonLost', {
        won: stats.winningTrades,
        lost: stats.losingTrades,
      }),
    },
    {
      label: t('indicatorsPage.backtestSharpe'),
      value: stats.sharpeRatio.toFixed(2),
    },
    {
      label: t('indicatorsPage.backtestFees'),
      value: quoteMoney(stats.totalFees, quote, { whole: true }),
    },
    {
      label: t('indicatorsPage.backtestAvgBars'),
      value: stats.averageBarsHeld.toFixed(1),
    },
  ]
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-[18px] @min-[760px]:grid-cols-4">
      {cells.map((cell) => (
        <div key={cell.label} className="min-w-0">
          <dt className="truncate text-[12.5px] text-muted-foreground">
            {cell.label}
          </dt>
          <dd>
            <b className="mt-1 block truncate font-display text-[25px] leading-[1.1] font-semibold tracking-[-0.045em] tabular-nums">
              {cell.value}
            </b>
            {cell.under ? (
              <span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">
                {cell.under}
              </span>
            ) : null}
            {cell.share === undefined ? null : (
              <span
                aria-hidden
                className="mt-2 block h-1.5 overflow-hidden rounded-[3px] bg-key"
              >
                <span
                  className={cn('block h-full rounded-[3px]', cell.fill)}
                  style={{
                    width: `${Math.max(0, Math.min(1, cell.share)) * 100}%`,
                  }}
                />
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Every trade, the newest first. */
function TradeLog({
  result,
  quote,
}: {
  result: BacktestResult
  quote: string
}) {
  const { t, i18n } = useTranslation()
  return (
    <ol
      aria-label={t('indicatorsPage.backtestTradeLog')}
      className="mt-2 -mb-2 max-h-[210px] overflow-y-auto text-[13px] tabular-nums [scrollbar-width:thin]"
    >
      {[...result.trades].reverse().map((trade) => (
        <li
          key={trade.entryIndex}
          className="grid h-[30px] grid-cols-[46px_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_72px_84px] items-center gap-3 pr-2"
        >
          <span className="font-semibold">
            {t(
              trade.direction === 'long'
                ? 'indicatorsPage.backtestLong'
                : 'indicatorsPage.backtestShort',
            )}
          </span>
          <span className="truncate text-muted-foreground">
            {shortMoment(trade.entryTs, i18n.language)}
          </span>
          <span className="truncate font-mono text-xs text-muted-foreground">
            {formatTokenPrice(trade.entryPrice)}
            {trade.exitPrice === null
              ? null
              : ` → ${formatTokenPrice(trade.exitPrice)}`}
          </span>
          <span className="truncate text-muted-foreground">
            {t(EXIT_REASONS[trade.exitReason])},{' '}
            {t('indicatorsPage.heldBars', { count: trade.bars })}
          </span>
          <b
            className={cn(
              'text-right font-semibold',
              moveClass(trade.pnlPercent * 100),
            )}
          >
            {formatMove(trade.pnlPercent * 100)}
          </b>
          <span className="truncate text-right text-muted-foreground">
            {quoteMoney(trade.pnl, quote, { signed: true, whole: true })}
          </span>
        </li>
      ))}
    </ol>
  )
}
