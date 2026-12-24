// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A new bot, written as one sentence: "Run EMA Cross on BTC-USDT at OKX, every
 * 1h candle, with 10% of equity."
 *
 * Under it, what that sentence would have done over the last 300 candles, with
 * the guards beside it: drag one and the trades it would have stopped go grey.
 * Mode is not in the sentence. Every bot starts on paper, and going live is its
 * own deliberate step.
 */
import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { mergeBotParams } from './bot-display'
import { useStrategyChoices } from './bot-strategies'
import { ensureBotTemplateScript } from './bot-templates'
import { GuardBars } from './guard-bars'
import { SizeWord } from './size-word'
import { TradePicture } from './trade-picture'
import {
  candleMs,
  useRehearsalCandles,
  useStrategyRead,
  useStrategyReads,
} from './use-bot-rehearsal'

import type { GuardKey } from './guard-bars'
import type { StrategyChoice } from './bot-strategies'
import type { PictureTrade } from './trade-picture'
import type { StrategyRead } from './use-bot-rehearsal'
import type { BotGuardConfig, BotSizing } from '@pairlens/bot-engine/types'
import type { PreviewParams } from '@/components/indicators/preview-params'
import type { GuardCode, Rehearsal } from '@/lib/bots/rehearsal'
import { PairWord } from '@/components/pair-picker/pair-word'
import { AccountLogo } from '@/components/accounts/account-look'
import { AskFinder, FinderMove } from '@/components/chrome/ask-finder'
import { AskField, AskWord } from '@/components/chrome/ask-word'
import { PAGE_COLUMN_FLUSH } from '@/components/chrome/page-chrome'
import { ParamTiles } from '@/components/indicators/param-tiles'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { quoteMoney, quoteOf, spanText } from '@/lib/bots/quote-money'
import { rehearse } from '@/lib/bots/rehearsal'
import { formatMove, moveClass } from '@/lib/format-move'
import { useMarketData } from '@/lib/market-data-provider'
import { toast } from '@/lib/messages'
import {
  DEFAULT_GUARDS,
  DEFAULT_SIZING,
  useBotsStore,
} from '@/stores/bots-store'
import { useDesktopCtaStore } from '@/stores/desktop-cta-store'
import { useIndicatorScriptsStore } from '@/stores/indicator-scripts-store'

/** Timeframes a bot can run on. Each venue's own list is cut down to these. */
const BOT_TIMEFRAMES = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '1d',
  '3d',
  '1w',
]

const DEFAULT_PAIR = 'BTC-USDT'
const DEFAULT_TIMEFRAME = '1h'

const STOPPED_BY: Record<GuardCode, GuardKey> = {
  'daily-loss': 'maxDailyLossPercent',
  'trade-cap': 'maxTradesPerDay',
  'position-cap': 'maxPositionQuote',
  cooldown: 'cooldownBars',
  'loss-streak': 'maxConsecutiveLosses',
}

export function NewBot({ create }: { create: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const loadScripts = useIndicatorScriptsStore((s) => s.load)
  const createBot = useBotsStore((s) => s.createBot)
  const loadBots = useBotsStore((s) => s.load)
  const marketData = useMarketData()
  const { markets, defaultMarket } = useAvailableMarkets()
  const { mine, ready, cannot } = useStrategyChoices()
  const askForDesktop = useDesktopCtaStore((s) => s.open)

  useEffect(() => {
    loadScripts()
    loadBots()
  }, [loadScripts, loadBots])

  // Perpetual-futures venues are not in this list, for two reasons that both
  // have to be fixed before a bot can run on one: the engine sizes in base
  // units and refuses leverage outright, and arming looks a key up by the raw
  // market id, so it finds none for a venue that borrows its spot sibling's.
  const venues = useMemo(
    () => markets.filter((m) => !m.assetClasses.includes('crypto-perp')),
    [markets],
  )
  const [pickedVenue, setVenue] = useState<string | null>(null)
  const market =
    pickedVenue ??
    (venues.some((m) => m.value === defaultMarket)
      ? defaultMarket
      : (venues.at(0)?.value ?? defaultMarket))
  const venueName = venues.find((m) => m.value === market)?.label ?? market

  const [pair, setPair] = useState(DEFAULT_PAIR)
  const [pickedTimeframe, setTimeframe] = useState(DEFAULT_TIMEFRAME)
  const timeframes = useMemo(() => {
    const served = marketData.getTimeframes(market)
    const usable = BOT_TIMEFRAMES.filter((tf) => served.includes(tf))
    return usable.length > 0 ? usable : BOT_TIMEFRAMES
  }, [marketData, market])
  const timeframe = timeframes.includes(pickedTimeframe)
    ? pickedTimeframe
    : timeframes[0]
  const target = { market, pair, timeframe }

  const choices = useMemo(() => [...mine, ...ready], [mine, ready])
  const [pickedStrategy, setStrategy] = useState<string | null>(null)
  const strategy =
    choices.find((choice) => choice.id === pickedStrategy) ??
    choices.find((choice) => choice.id === create) ??
    choices.at(0) ??
    null

  const [params, setParams] = useState<PreviewParams | null>(null)
  const [sizing, setSizing] = useState<BotSizing>(DEFAULT_SIZING)
  const [guards, setGuards] = useState<BotGuardConfig>(DEFAULT_GUARDS)
  const [typedName, setName] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [hot, setHot] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const candles = useRehearsalCandles(target)
  const read = useStrategyRead(strategy, params, target, candles.data)
  const reads = useStrategyReads(choices, target, candles.data, listOpen)
  const answer = candles.data ? read.data : undefined
  const result = useMemo(
    () => (answer ? replay(answer, sizing, guards) : null),
    [answer, sizing, guards],
  )

  const quote = quoteOf(pair)
  const suggested = strategy ? `${strategy.name} · ${pair}` : ''
  const name = (typedName ?? suggested).trim()
  const meta = strategy?.meta ?? answer?.meta ?? null

  const pickStrategy = (id: string) => {
    setStrategy(id)
    setParams(null)
  }
  const openScript = (id?: string) =>
    void navigate({ to: '/indicators', search: id ? { script: id } : {} })

  const made = (choice: StrategyChoice) => {
    const its = reads.get(choice.id)
    if (!its) return null
    const run = replay(its, sizing, {})
    if (run.won + run.lost === 0) return t('botsPage.write.noTrades')
    return <FinderMove percent={run.netShare * 100} />
  }
  const row = (choice: StrategyChoice) => ({
    value: choice.id,
    label: choice.name,
    hint: choice.hint,
    result: made(choice),
  })

  const submit = async () => {
    if (!strategy || creating) return
    setCreating(true)
    try {
      // A ready-made strategy becomes one of the user's scripts only now. One
      // that was only looked at should leave nothing behind.
      const made = strategy.template
        ? await ensureBotTemplateScript(strategy.template)
        : { scriptId: strategy.id, meta: strategy.meta }
      const id = createBot({
        name: name || strategy.name,
        scriptId: made.scriptId,
        market,
        pair,
        timeframe,
        params: made.meta ? mergeBotParams(made.meta, params ?? undefined) : {},
        sizing,
        guards,
      })
      void navigate({ to: '/bots', search: { bot: id }, replace: true })
    } catch (error) {
      setCreating(false)
      toast.error(t('botsPage.templateFailed'), {
        description: error instanceof Error ? error.message : String(error),
      })
    }
  }

  const whole = answer ? answer.bars.length - answer.start : 0
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-2.5 pb-2.5">
      <AskField
        fill="var(--section-bots)"
        className="shrink-0"
        textClassName="text-[clamp(26px,4cqi,60px)]"
      >
        <Trans
          i18nKey={
            sizing.kind === 'percent-equity'
              ? 'botsPage.write.sentenceShare'
              : 'botsPage.write.sentenceAmount'
          }
          components={{
            strategy: (
              <AskFinder
                label={t('botsPage.write.strategy')}
                word={strategy?.name ?? t('botsPage.write.strategy')}
                value={strategy?.id ?? null}
                groups={[
                  { label: t('botsPage.groupStrategies'), rows: mine.map(row) },
                  { label: t('botsPage.groupTemplates'), rows: ready.map(row) },
                  {
                    label: t('botsPage.groupUndeployable'),
                    rows: cannot.map((script) => ({
                      value: script.id,
                      label: script.name,
                      hint: script.reason,
                      instead: {
                        text: t('botsPage.write.openScript'),
                        onPress: () => openScript(script.id),
                      },
                    })),
                  },
                ]}
                placeholder={t('botsPage.write.searchStrategies')}
                none={t('botsPage.write.noStrategy')}
                note={t('botsPage.write.madeNote', {
                  count: whole || 300,
                })}
                action={
                  <button
                    type="button"
                    onClick={() => openScript()}
                    className="flex h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-chip bg-solid-foreground px-3 text-[13px] font-semibold text-solid outline-hidden focus-visible:ring-2 focus-visible:ring-current"
                  >
                    <Plus className="size-[15px]" strokeWidth={2.5} />
                    {t('botsPage.write.writeYourOwn')}
                  </button>
                }
                onChange={pickStrategy}
                onOpenChange={setListOpen}
              />
            ),
            pair: (
              <PairWord
                market={market}
                venue={venueName}
                pair={pair}
                onChange={setPair}
              />
            ),
            venue: (
              <AskFinder
                label={t('botsPage.venue')}
                word={venueName}
                value={market}
                inline
                groups={[
                  {
                    label: t('botsPage.venue'),
                    rows: venues.map((venue) => ({
                      value: venue.value,
                      label: venue.label,
                      icon: (
                        <AccountLogo
                          kind="exchange"
                          venue={venue.value}
                          size={28}
                        />
                      ),
                      ...(venue.desktopOnly
                        ? {
                            instead: {
                              text: t('botsPage.write.needsDesktop'),
                              onPress: () => askForDesktop(),
                            },
                          }
                        : {}),
                    })),
                  },
                ]}
                placeholder={t('botsPage.write.searchVenues')}
                none={t('botsPage.write.noVenue')}
                onChange={setVenue}
              />
            ),
            timeframe: (
              <AskWord
                label={t('botsPage.timeframe')}
                value={timeframe}
                options={timeframes.map((tf) => ({
                  value: tf,
                  label: tf,
                  hint: t('botsPage.write.candlesAre', {
                    count: 300,
                    span: spanText(300 * candleMs(tf), i18n.language),
                  }),
                }))}
                onChange={setTimeframe}
              />
            ),
            size: <SizeWord sizing={sizing} pair={pair} onChange={setSizing} />,
          }}
        />
      </AskField>

      <div className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-2.5 min-[1000px]:min-h-[560px] min-[1000px]:grid-cols-[minmax(0,1fr)_384px]">
        <section
          className={cn(
            PAGE_COLUMN_FLUSH,
            'flex min-h-[460px] flex-col pt-5 pb-3.5 pl-[22px] select-none',
          )}
        >
          <Outcome
            result={result}
            answer={answer ?? null}
            busy={candles.isPending || read.isPending || read.isPlaceholderData}
            problem={
              candles.isError
                ? t('botsPage.write.noCandles', { pair, venue: venueName })
                : read.isError
                  ? t('botsPage.write.scriptFailed', {
                      error: read.error.message,
                    })
                  : null
            }
            timeframe={timeframe}
          />
          {answer && result ? (
            <TradePicture
              className="mt-4"
              label={t('botsPage.write.pictureLabel', { pair, count: whole })}
              line={answer.bars
                .slice(answer.start)
                .map((bar) => ({ ts: bar.ts, price: bar.close }))}
              span={[answer.bars[answer.start].ts, answer.bars.at(-1)?.ts ?? 0]}
              trades={onPicture(result, answer)}
              halt={
                result.halt
                  ? {
                      at: answer.bars[result.halt.at].ts,
                      text: t(
                        result.halt.code === 'daily-loss'
                          ? 'botsPage.write.stoppedByLoss'
                          : 'botsPage.write.stoppedByStreak',
                      ),
                    }
                  : null
              }
              note={
                result.trades.length + result.prevented.length === 0
                  ? t('botsPage.write.noSignal', { count: whole })
                  : null
              }
              hot={hot}
              onHot={setHot}
              money={(value) =>
                quoteMoney(value, quote, { signed: true, whole: true })
              }
            />
          ) : null}
        </section>

        <section
          className={cn(
            PAGE_COLUMN_FLUSH,
            'flex flex-col min-[1000px]:h-0 min-[1000px]:min-h-full',
          )}
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-5 pb-4 [scrollbar-width:none]">
            {strategy ? (
              <>
                <h2 className="font-display text-[23px] leading-none font-semibold tracking-[-0.045em] text-balance">
                  {strategy.name}
                </h2>
                {meta ? (
                  <ParamTiles
                    className="mt-3"
                    meta={meta}
                    params={mergeBotParams(meta, params ?? undefined)}
                    onChange={setParams}
                  />
                ) : null}
              </>
            ) : null}
            <h2 className="mt-6 font-display text-[23px] leading-none font-semibold tracking-[-0.045em]">
              {t('botsPage.stepGuards')}
            </h2>
            <p className="mt-1.5 mb-4 text-[13.5px] leading-[1.4] text-pretty text-muted-foreground">
              {t('botsPage.guards.how')}
            </p>
            <GuardBars
              guards={guards}
              quote={quote}
              stopped={result?.halt ? STOPPED_BY[result.halt.code] : null}
              onChange={setGuards}
              onDrag={setGuards}
            />
          </div>

          <div className="shrink-0 border-t border-(--pane-rule) px-5 pt-4 pb-5">
            <label className="flex h-12 cursor-text items-center gap-2.5 rounded-[13px] bg-raised px-3.5 has-focus-visible:ring-2 has-focus-visible:ring-foreground">
              <span className="text-[13px] text-muted-foreground">
                {t('common.name')}
              </span>
              <input
                aria-label={t('botsPage.namePlaceholder')}
                autoComplete="off"
                value={typedName ?? suggested}
                onChange={(event) => setName(event.target.value)}
                className="min-w-0 flex-1 bg-transparent font-display text-[17px] font-semibold tracking-[-0.03em] outline-hidden"
              />
            </label>
            <p className="my-3 flex items-center gap-[9px] text-[13px] leading-[1.35] text-muted-foreground">
              <span className="rounded-[7px] bg-solid px-2 py-1 text-xs leading-none font-semibold text-solid-foreground">
                {t('botsPage.modePaper')}
              </span>
              {t('botsPage.write.startsOnPaper')}
            </p>
            <Button
              className="h-11 w-full rounded-xl text-[15px]"
              disabled={!strategy || creating || !pair.includes('-')}
              onClick={() => void submit()}
            >
              {creating ? <Spinner className="size-4" /> : null}
              {t('botsPage.createBot')}
              {creating ? null : <ArrowRight className="size-4" />}
            </Button>
          </div>
        </section>
      </div>
    </div>
  )
}

function replay(
  read: StrategyRead,
  sizing: BotSizing,
  guards: BotGuardConfig,
): Rehearsal {
  const spec = read.meta.strategy
  if (!spec) throw new Error('Not a strategy')
  return rehearse({
    bars: read.bars,
    targets: read.targets,
    start: read.start,
    spec,
    sizing,
    guards,
  })
}

function onPicture(result: Rehearsal, read: StrategyRead): Array<PictureTrade> {
  const draw =
    (prevented: boolean) => (trade: Rehearsal['trades'][number]) => ({
      id: String(trade.from),
      from: read.bars[trade.from].ts,
      to: read.bars[trade.to].ts,
      entry: trade.entry,
      exit: trade.exit,
      pnl: trade.pnl,
      kind: prevented
        ? ('prevented' as const)
        : trade.open
          ? ('open' as const)
          : ('closed' as const),
    })
  return [
    ...result.trades.map(draw(false)),
    ...result.prevented.map(draw(true)),
  ]
}

/** The one number the sentence comes to, and how it got there. */
function Outcome({
  result,
  answer,
  busy,
  problem,
  timeframe,
}: {
  result: Rehearsal | null
  answer: StrategyRead | null
  busy: boolean
  problem: string | null
  timeframe: string
}) {
  const { t, i18n } = useTranslation()
  if (problem) {
    return (
      <p className="max-w-[56ch] pr-[22px] text-[15px] font-medium text-pretty">
        {problem}
      </p>
    )
  }
  if (!result || !answer) {
    return (
      <p
        role="status"
        className="flex items-center gap-2.5 text-[15px] font-medium text-muted-foreground"
      >
        <Spinner className="size-4" />
        {t('botsPage.write.replaying')}
      </p>
    )
  }
  const count = answer.bars.length - answer.start
  const closed = result.won + result.lost
  const open = result.trades.some((trade) => trade.open)
  const fee = (answer.meta.strategy?.fee ?? 0) * 100
  const share = result.netShare * 100
  return (
    <div
      className={cn(
        'flex flex-wrap items-end gap-x-4 gap-y-2 pr-[22px] transition-opacity',
        busy && 'opacity-55',
      )}
    >
      <strong
        className={cn(
          '-ml-[0.04em] font-display text-[clamp(48px,7cqi,78px)] leading-[0.82] font-bold tracking-[-0.07em] tabular-nums',
          closed > 0 && moveClass(share),
        )}
      >
        {closed > 0 ? formatMove(share) : '0%'}
      </strong>
      <p className="min-w-0 text-sm leading-[1.4] text-muted-foreground">
        <b className="block text-[15px] font-semibold text-foreground">
          {t('botsPage.write.closedOver', {
            count,
            span: spanText(count * candleMs(timeframe), i18n.language),
          })}
        </b>
        {[
          t('botsPage.write.closed', {
            count: closed,
            won: result.won,
            lost: result.lost,
          }),
          open ? t('botsPage.write.stillOpen') : '',
          result.prevented.length > 0
            ? t('botsPage.write.prevented', { count: result.prevented.length })
            : '',
          fee > 0
            ? t('botsPage.write.fees', { fee: Number(fee.toFixed(3)) })
            : '',
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
    </div>
  )
}
