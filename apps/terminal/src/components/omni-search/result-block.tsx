// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The block the current row opens into: what it is, and the one thing Enter
 * does with it.
 *
 * It is painted in the row's own colour and joined to it, so there is never a
 * question about which row it belongs to. A pair brings its last day; the rest
 * bring a picture or a sentence. A price that has not come yet holds its place
 * and can be opened without it.
 */
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Palette, Zap } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { ResultFace, pairWords, resultIcon, resultName } from './result-look'
import { venueClassVisual } from './result-row'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type {
  ActionResult,
  IndicatorResult,
  MarketResult,
  PairResult,
} from './omni-search-types'
import type { SearchResult } from './result-look'
import type { SearchPrices } from './use-search-prices'
import {
  PanePreview,
  resolvePreviewArchetype,
} from '@/components/layout/pane-preview'
import { TokenIdentityBadge } from '@/components/pair-picker/token-identity-badge'
import { WorkspaceLayoutPreview } from '@/components/workspace-store/workspace-layout-preview'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useDayBars } from '@/hooks/use-day-stats'
import { assetClassIcon } from '@/lib/asset-class/icons'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { summarizeDay } from '@/lib/day-stats'
import { formatBookPrice, formatPredictionPrice } from '@/lib/format-price'
import { formatMove } from '@/lib/format-move'

const TITLE =
  'font-display font-bold tracking-[-0.05em] leading-none text-balance [overflow-wrap:anywhere]'
const SENTENCE = 'mt-2 max-w-[340px] text-[15px] leading-[1.4]'

type ResultBlockProps = {
  result: SearchResult
  prices: SearchPrices
  /** The chart behind the search, to compare a venue with. */
  here: MarketRef | null
  onOpen: () => void
}

export function ResultBlock({
  result,
  prices,
  here,
  onOpen,
}: ResultBlockProps) {
  return (
    <div className="search-block-in absolute inset-0 flex flex-col px-[22px] pt-[18px] pb-4 pl-[26px]">
      <Heading result={result} prices={prices} />
      {result.type === 'pair' ? (
        <PairBody result={result} prices={prices} />
      ) : result.type === 'market' ? (
        <MarketBody result={result} prices={prices} here={here} />
      ) : (
        <PlainBody result={result} />
      )}
      <OpenButton result={result} onOpen={onOpen} />
    </div>
  )
}

function Heading({
  result,
  prices,
}: {
  result: SearchResult
  prices: SearchPrices
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  let Icon = resultIcon(result)
  let kind = ''
  let aside = ''
  switch (result.type) {
    case 'pair': {
      const ref = prices.refOf(result.pair)
      const visual = assetClassVisual(ref.cls)
      Icon = assetClassIcon(ref.cls)
      kind = t(visual.labelKey)
      aside = markets.find((m) => m.value === ref.market)?.label ?? ref.market
      break
    }
    case 'market':
      Icon = ArrowLeftRight
      kind = t('search.kind.market')
      aside = result.assetClass
        ? t(venueClassVisual(result.assetClass).labelKey)
        : ''
      break
    case 'action':
      Icon = result.theme ? Palette : Zap
      kind = t(result.theme ? 'search.kind.theme' : 'search.kind.action')
      break
    case 'indicator':
      kind = t('search.kind.indicator')
      aside = result.group
      break
    case 'plugin':
      kind = t('search.kind.plugin')
      aside = t(result.enabled ? 'search.pluginOn' : 'search.pluginOff')
      break
    case 'ask':
      return (
        <header className="flex items-center gap-[7px] text-[13.5px] font-semibold">
          {t('assistantDock.title')}
        </header>
      )
    default:
      kind = t(KIND_KEY[result.type])
  }
  return (
    <header className="flex items-center gap-[7px] text-[13.5px] font-semibold">
      <Icon className="size-[17px] shrink-0" strokeWidth={2.1} />
      <span className="truncate">{kind}</span>
      <span className="ml-auto truncate font-medium">{aside}</span>
    </header>
  )
}

const KIND_KEY = {
  page: 'search.kind.page',
  workspace: 'search.kind.workspace',
  workflow: 'search.kind.workflow',
  notification: 'search.kind.notification',
  pane: 'search.kind.pane',
} as const

// ── A pair ───────────────────────────────────────────────────────────

/** Rows are walked past quickly; only the one you stop on asks its venue. */
const SETTLE_MS = 160

function PairBody({
  result,
  prices,
}: {
  result: PairResult
  prices: SearchPrices
}) {
  const { t } = useTranslation()
  const { pair } = result
  const ref = useMemo(() => prices.refOf(pair), [prices, pair])
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [])

  const bars = useDayBars(ref.market, ref.id, settled && prices.online)
  const day = useMemo(
    () => (bars.data ? summarizeDay(bars.data, Date.now()) : null),
    [bars.data],
  )
  const closes = useMemo(
    () =>
      (bars.data ?? [])
        .slice()
        .sort((a, b) => a.ts - b.ts)
        .slice(-24)
        .map((bar) => bar.close)
        .filter((close) => Number.isFinite(close)),
    [bars.data],
  )

  const quote = prices.priceOf(pair)
  const known = quote === 'waiting' ? null : quote
  const price = known?.price ?? (day ? (closes.at(-1) ?? null) : null)
  const change =
    known?.change24h ??
    (day && price !== null && day.open > 0
      ? (price / day.open - 1) * 100
      : null)
  // Waiting for the first number, as opposed to there being none to wait for.
  const waiting = price === null && prices.online && !bars.isFetched
  const format =
    ref.cls === 'prediction' ? formatPredictionPrice : formatBookPrice

  const { name, aside } = pairWords(pair)
  return (
    <>
      <div className="mt-3.5 flex shrink-0 flex-col items-start">
        <ResultFace result={result} size="pair" />
        <h2
          className={cn(TITLE, 'mt-3 line-clamp-3')}
          style={{ fontSize: fit(name, [10, 50], [15, 42], [22, 31], 25) }}
        >
          {name}
        </h2>
        <p className={cn(SENTENCE, 'line-clamp-2')}>{aside}</p>
        <span className="mt-1.5 empty:hidden [&>*]:bg-ink/12 [&>*]:text-ink">
          <TokenIdentityBadge entry={pair} />
        </span>
      </div>
      <div className="mt-auto mb-3 h-[74px] min-h-0 shrink">
        {closes.length > 1 && <DayLine closes={closes} />}
      </div>
      {price !== null ? (
        <div className="flex items-baseline gap-2.5">
          <b className="font-display text-[38px] leading-none font-semibold tracking-[-0.05em] tabular-nums">
            {format(price)}
          </b>
          {!prices.online ? (
            <AtTime at={prices.pricedAt} />
          ) : (
            change !== null && (
              <span className="text-[15px] font-semibold">
                {t('search.today', { change: formatMove(change) })}
              </span>
            )
          )}
        </div>
      ) : waiting ? (
        <div className="flex h-[38px] items-center gap-2.5">
          <i className="search-bar h-[30px] w-[176px] rounded-lg bg-ink/24" />
          <i className="search-bar h-3 w-[84px] rounded-[3px] bg-ink/24" />
        </div>
      ) : (
        !prices.online && (
          <p className="text-[15px] leading-[1.35] font-medium">
            {t('search.noPriceOffline')}
          </p>
        )
      )}
      {day && price !== null && day.high > day.low ? (
        <DayRange low={day.low} high={day.high} price={price} format={format} />
      ) : (
        waiting && <DayRangeWaiting />
      )}
    </>
  )
}

function AtTime({ at }: { at: number | null }) {
  const { t, i18n } = useTranslation()
  if (at === null) return null
  return (
    <span className="text-[15px] font-semibold">
      {t('search.priceAt', { time: clock(at, i18n.language) })}
    </span>
  )
}

export function clock(at: number, language: string): string {
  return new Date(at).toLocaleTimeString(language, {
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** The first size whose length the text still fits, or the last one. */
function fit(
  text: string,
  ...steps: [...Array<[number, number]>, number]
): number {
  const last = steps.at(-1) as number
  for (const step of steps) {
    if (Array.isArray(step) && text.length <= step[0]) return step[1]
  }
  return last
}

function DayLine({ closes }: { closes: Array<number> }) {
  const low = Math.min(...closes)
  const span = Math.max(...closes) - low || 1
  const path = closes
    .map(
      (close, i) =>
        `${i ? 'L' : 'M'}${((i / (closes.length - 1)) * 340).toFixed(1)} ${(74 - ((close - low) / span) * 74).toFixed(1)}`,
    )
    .join('')
  return (
    <svg
      viewBox="0 0 340 74"
      preserveAspectRatio="none"
      aria-hidden
      className="size-full overflow-visible"
    >
      <path
        d={path}
        pathLength={1}
        className="search-line fill-none stroke-ink"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function DayRange({
  low,
  high,
  price,
  format,
}: {
  low: number
  high: number
  price: number
  format: (price: number) => string
}) {
  const { t } = useTranslation()
  const at = Math.max(0, Math.min(1, (price - low) / (high - low)))
  return (
    <div className="relative mt-3.5 flex justify-between pt-3 font-mono text-xs font-medium tabular-nums">
      <i className="absolute inset-x-0 top-0 h-1 rounded-full bg-ink/22" />
      <i
        className="search-dot absolute -top-[3px] -ml-[5px] size-2.5 rounded-full bg-ink"
        style={{ left: `${at * 100}%` }}
      />
      <span>{format(low)}</span>
      <em className="font-sans not-italic">{t('search.dayRange')}</em>
      <span>{format(high)}</span>
    </div>
  )
}

function DayRangeWaiting() {
  const { t } = useTranslation()
  return (
    <div className="relative mt-3.5 flex items-center justify-between pt-3 text-xs font-medium">
      <i className="absolute inset-x-0 top-0 h-1 rounded-full bg-ink/22" />
      <i className="search-bar h-[9px] w-[58px] rounded-[3px] bg-ink/24" />
      <em className="not-italic">{t('search.dayRange')}</em>
      <i className="search-bar h-[9px] w-[58px] rounded-[3px] bg-ink/24" />
    </div>
  )
}

// ── A venue ──────────────────────────────────────────────────────────

function MarketBody({
  result,
  prices,
  here,
}: {
  result: MarketResult
  prices: SearchPrices
  here: MarketRef | null
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const there = here ? prices.priceAt(result.marketId, here.id) : null
  const mine = here ? prices.priceAt(here.market, here.id) : null
  const compare =
    here && !result.isActive && there !== null && mine !== null
      ? { pair: here.id, there, difference: there - mine }
      : null
  const venue =
    markets.find((m) => m.value === here?.market)?.label ?? here?.market

  return (
    <>
      <div className="mt-3.5 flex flex-col items-start">
        <ResultFace result={result} size="hero" />
        <h2
          className={cn(TITLE, 'mt-3')}
          style={{ fontSize: fit(result.label, [11, 58], 44) }}
        >
          {result.label}
        </h2>
        {result.assetClass && (
          <p className={SENTENCE}>
            {t(venueClassVisual(result.assetClass).nameKey)}
          </p>
        )}
      </div>
      <div className="flex-1" />
      {compare && (
        <div className="flex items-baseline gap-2.5">
          <b className="font-display text-[38px] leading-none font-semibold tracking-[-0.05em] tabular-nums">
            {formatBookPrice(compare.there)}
          </b>
          <span className="text-[15px] leading-[1.3] font-semibold">
            {t(
              compare.difference === 0
                ? 'search.priceThereSame'
                : compare.difference > 0
                  ? 'search.priceThereMore'
                  : 'search.priceThereLess',
              {
                pair: compare.pair,
                difference: formatBookPrice(Math.abs(compare.difference)),
                venue,
              },
            )}
          </span>
        </div>
      )}
      {result.isActive ? (
        <p className={cn(SENTENCE, 'font-semibold')}>
          {t('search.tradingHere')}
        </p>
      ) : (
        result.desktopOnly && (
          <p className={cn(SENTENCE, 'font-semibold')}>
            {t('search.browserCannotReach', { name: result.label })}
          </p>
        )
      )}
    </>
  )
}

// ── Everything else ──────────────────────────────────────────────────

function PlainBody({
  result,
}: {
  result: Exclude<SearchResult, PairResult | MarketResult>
}) {
  const { t } = useTranslation()
  const name = resultName(result)
  const Icon = resultIcon(result)

  switch (result.type) {
    case 'workspace':
      return (
        <>
          <WorkspaceLayoutPreview
            layout={result.layout}
            detailed
            className="mt-4 h-[168px] shrink-0 rounded-2xl border-0 bg-card p-1.5 text-foreground"
          />
          <Title name={name} size={fit(name, [18, 42], 34)} />
          <Sentence text={result.description} />
          <div className="flex-1" />
        </>
      )
    case 'pane':
      return (
        <>
          <PanePreview
            archetype={resolvePreviewArchetype(result)}
            title={name}
            className="mt-4 h-[186px] shrink-0 rounded-2xl border-0 text-foreground"
          />
          <Title name={name} size={fit(name, [16, 42], 34)} />
          <Sentence text={result.description} />
          <div className="flex-1" />
        </>
      )
    case 'plugin':
      return (
        <>
          <div className="mt-3.5">
            <ResultFace result={result} size="hero" />
          </div>
          <Title name={name} size={fit(name, [14, 50], [26, 38], 30)} />
          <Sentence text={result.description} />
          <div className="flex-1" />
        </>
      )
    case 'indicator':
      return (
        <>
          <Title name={name} size={fit(name, [12, 58], [22, 38], 32)} />
          <div className="flex-1" />
          <IndicatorSentence result={result} />
        </>
      )
    case 'action':
      return <ActionBody result={result} />
    case 'ask':
      return (
        <>
          <div className="flex-1" />
          <Title name={name} size={fit(name, [40, 40], 30)} />
          <Sentence text={t('search.nothingHere')} />
        </>
      )
    default:
      return (
        <>
          <div className="flex-1" />
          <Icon className="-ml-[7px] size-[104px]" strokeWidth={2} />
          <Title name={name} size={fit(name, [14, 50], [26, 40], 32)} />
          <Sentence
            text={'description' in result ? result.description : undefined}
          />
        </>
      )
  }
}

function IndicatorSentence({ result }: { result: IndicatorResult }) {
  const { t } = useTranslation()
  return (
    <p className={cn(SENTENCE, 'font-semibold')}>
      {t(result.separate ? 'search.drawnBelow' : 'search.drawnOver')}
    </p>
  )
}

function ActionBody({ result }: { result: ActionResult }) {
  const { t } = useTranslation()
  const { resolvedTheme } = useTheme()
  const Icon = resultIcon(result)
  if (result.theme) {
    const { name, colors } = result.theme
    const palette = colors
      ? resolvedTheme === 'dark'
        ? colors.dark
        : colors.light
      : DEFAULT_PALETTE
    return (
      <>
        <div className="mt-4 mb-3.5 flex min-h-0 flex-1 overflow-hidden rounded-2xl bg-ink">
          {palette.slice(0, 5).map((color, i) => (
            <i
              key={i}
              className="search-stripe flex-1"
              style={{ background: color, animationDelay: `${i * 35}ms` }}
            />
          ))}
        </div>
        <Title name={name} size={fit(name, [14, 52], 40)} />
        <Sentence text={t('search.tryingTheme')} />
      </>
    )
  }
  return (
    <>
      <div className="flex-1" />
      {result.shortcut ? (
        <BigKeys shortcut={result.shortcut} />
      ) : (
        <Icon className="-ml-[7px] size-[104px]" strokeWidth={2} />
      )}
      <Title name={result.label} size={fit(result.label, [30, 40], 32)} />
      <Sentence
        text={
          result.shortcut ? t('search.actionHints.keys') : result.description
        }
      />
    </>
  )
}

/** The look the terminal has with no theme on. */
const DEFAULT_PALETTE = [
  'var(--ink)',
  'var(--field-iris)',
  'var(--field-gold)',
  'var(--field-green)',
  'var(--cream)',
]

function BigKeys({ shortcut }: { shortcut: string }) {
  const apple = /^([⌃⌥⇧⌘]+)(.+)$/u.exec(shortcut)
  const keys = apple
    ? [...apple[1], apple[2]]
    : shortcut.split(/\+(?!$)/).filter(Boolean)
  return (
    <div className="mb-4 flex gap-2.5">
      {keys.map((key, i) => (
        <kbd
          key={i}
          className="flex h-[74px] min-w-[78px] items-center justify-center rounded-[18px] bg-ink px-[18px] font-display text-[34px] leading-none font-semibold text-cream shadow-[0_7px_0_color-mix(in_srgb,var(--ink)_55%,transparent)]"
        >
          {key}
        </kbd>
      ))}
    </div>
  )
}

function Title({ name, size }: { name: string; size: number }) {
  return (
    <h2
      className={cn(TITLE, 'mt-4 line-clamp-3 shrink-0')}
      style={{ fontSize: size }}
    >
      {name}
    </h2>
  )
}

function Sentence({ text }: { text?: string }) {
  return text ? <p className={cn(SENTENCE, 'line-clamp-3')}>{text}</p> : null
}

// ── What Enter does ──────────────────────────────────────────────────

function openLabelKey(result: SearchResult): string | null {
  switch (result.type) {
    case 'pair':
      return 'search.do.openChart'
    case 'market':
      if (result.isActive) return null
      return result.desktopOnly ? 'nav.getDesktopApp' : 'search.switchMarket'
    case 'indicator':
      return 'search.do.addToChart'
    case 'pane':
      return 'search.addPane'
    case 'ask':
      return 'search.do.ask'
    case 'action':
      if (result.theme) return 'search.do.keepTheme'
      return result.id.startsWith('settings-')
        ? 'search.footer.open'
        : 'search.do.doIt'
    default:
      return 'search.footer.open'
  }
}

function OpenButton({
  result,
  onOpen,
}: {
  result: SearchResult
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const label = openLabelKey(result)
  if (!label) return null
  return (
    <EnterButton
      onClick={onOpen}
      className="mt-4 bg-ink text-cream [&_kbd]:bg-cream/16"
    >
      {t(label)}
    </EnterButton>
  )
}

/** The one button of the block, with the key that presses it. */
export function EnterButton({
  className,
  children,
  onClick,
}: {
  className?: string
  children: React.ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      // The query keeps the keyboard: Enter is a button there already.
      tabIndex={-1}
      onClick={onClick}
      className={cn(
        'flex h-[50px] w-full shrink-0 cursor-pointer items-center justify-between rounded-board pr-[13px] pl-[17px] font-display text-lg leading-none font-semibold tracking-tight transition-transform active:scale-[0.98]',
        className,
      )}
    >
      {children}
      <kbd className="flex h-6 items-center rounded-[7px] px-[9px] font-display text-xs leading-none font-semibold">
        Enter
      </kbd>
    </button>
  )
}
