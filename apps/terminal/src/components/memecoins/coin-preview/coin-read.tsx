// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A coin in one look: what it did, who is trading it, and what is wrong with
 * it. The card on a board and the sheet on a phone are both this, at the two
 * type sizes of `--coin-type`; every size in here is measured in `em` of it.
 *
 * It reads from top to bottom in the order a trader decides in, and the one
 * loud thing on it is the verdict: solid gold when there are two warnings or
 * more, and never green, because nothing here can say that a coin is safe.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import { VerdictIcon } from './verdict-icon'
import {
  chainNameOf,
  formatShare,
  formatUsd,
  verdictWords,
} from './verdict-words'
import type { ReactNode } from 'react'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

import type { CoinChartState } from '@/hooks/use-coin-preview'
import type { CoinMove, LookAlikes } from '@/lib/memecoins/coin-facts'
import type { CoinVerdict, HolderBar } from '@/lib/memecoins/verdict'
import {
  TokenMark,
  formatCount,
  formatWorth,
} from '@/components/memecoins/memecoin-pane-primitives'
import { formatPrice } from '@/lib/format-price'
import {
  ageMsOf,
  movesOf,
  peakOf,
  tradedLately,
} from '@/lib/memecoins/coin-facts'
import { worthOf } from '@/lib/memecoins/coin-trend'
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  barPaths,
  fillBars,
  linePaths,
} from '@/lib/memecoins/preview-chart'
import { isFactory, judgeCoin } from '@/lib/memecoins/verdict'

export type CoinReadProps = {
  token: LaunchpadToken
  chart: CoinChartState
  lookAlikes: LookAlikes | null
  /** Who holds it is still on its way. */
  checking: boolean
  now: number
}

/** The four windows, and the bar lengths, in the shorthand of the board. */
function length(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`
  return ms < 3_600_000
    ? `${Math.round(ms / 60_000)}m`
    : `${Math.round(ms / 3_600_000)}h`
}

/** "2h 14m": on a coin of two hours the minutes are still the news. */
export function formatLife(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return `${Math.floor(hours / 24)}d`
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`
}

/** Where it comes from and how old it is, or the chain it lives on. */
function useCoinOrigin(token: LaunchpadToken, now: number): string {
  const { t } = useTranslation()
  if (token.stage === 'legendary') return chainNameOf(token) ?? token.symbol
  const age = ageMsOf(token, now)
  if (age === null) return token.launchpad ?? ''
  const old = t('memecoins.preview.old', { age: formatLife(age) })
  return token.launchpad ? `${token.launchpad}, ${old}` : old
}

/**
 * The coin itself: its picture, and what the whole of it is worth.
 *
 * The market cap leads because it is the number that compares: a price says
 * nothing until you know how many tokens there are. It is still there, for
 * whoever is about to pay it.
 */
export function CoinHead({
  named = true,
  now,
  token,
}: {
  /** False where the row that says its name is still in sight. */
  named?: boolean
  now: number
  token: LaunchpadToken
}) {
  const { t } = useTranslation()
  const origin = useCoinOrigin(token, now)
  return (
    <div className="coin-head flex items-center gap-3">
      <TokenMark
        address={token.address}
        className="coin-picture"
        iconUrl={token.iconUrl}
        // Of its own, or the last coin's picture stays until this one is here.
        key={token.address}
        symbol={token.symbol}
      />
      <div className="min-w-0 flex-1">
        {named && (
          // A name can carry marks that turn the text around it.
          <bdi className="block truncate font-display text-[1.2em] leading-[1.2] font-semibold tracking-[-0.025em]">
            {token.name || token.symbol}
          </bdi>
        )}
        {named && (
          <span className="mt-0.5 block truncate text-[0.96em] text-quiet">
            {origin}
          </span>
        )}
        <p className={cn('flex items-baseline gap-[7px]', named && 'mt-[7px]')}>
          <strong className="font-display text-[2.24em] leading-none font-semibold tracking-[-0.045em] tabular-nums">
            {formatWorth(worthOf(token))}
          </strong>
          <span className="min-w-0 truncate text-quiet">
            {t('memecoins.stats.marketCap')}
          </span>
        </p>
        <p className="mt-[5px] flex items-baseline gap-[5px] text-quiet">
          {t('memecoins.stats.price')}
          <span className="font-mono text-[0.96em] text-foreground tabular-nums">
            {token.priceUsd === null ? '--' : formatPrice(token.priceUsd)}
          </span>
          {!named && (
            <span className="ml-auto min-w-0 truncate pl-2">{origin}</span>
          )}
        </p>
      </div>
    </div>
  )
}

export function CoinRead({
  token,
  chart,
  lookAlikes,
  checking,
  now,
}: CoinReadProps) {
  const verdict = useMemo(() => judgeCoin(token), [token])
  return (
    <>
      <Chart chart={chart} token={token} />
      <Moves chart={chart} moves={movesOf(token, now)} token={token} />
      <Trades token={token} />
      <Verdict
        checking={checking}
        lookAlikes={lookAlikes}
        token={token}
        verdict={verdict}
      />
    </>
  )
}

// ── What it did ──────────────────────────────────────────────────────

function Chart({
  chart,
  token,
}: {
  chart: CoinChartState
  token: LaunchpadToken
}) {
  const { t } = useTranslation()
  const week = token.history?.week ?? []
  const line = useMemo(() => (week.length > 1 ? linePaths(week) : null), [week])
  const bars = useMemo(
    () =>
      chart.state === 'ready'
        ? barPaths(fillBars(chart.chart, chart.at))
        : null,
    [chart],
  )

  if (line) {
    return (
      <Plot label={t('memecoins.preview.chartWeek')}>
        <path
          d={line.area}
          fill={line.rising ? 'var(--up-wash)' : 'var(--down-wash)'}
        />
        <path
          d={line.line}
          fill="none"
          stroke={line.rising ? 'var(--up)' : 'var(--down)'}
          strokeLinejoin="round"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </Plot>
    )
  }
  if (bars && chart.state === 'ready') {
    return (
      <Plot
        label={t('memecoins.preview.chartBars', {
          length: length(chart.chart.barMs),
        })}
      >
        <path d={bars.up} fill="var(--up)" />
        <path d={bars.down} fill="var(--down)" />
      </Plot>
    )
  }
  return (
    <div className="coin-chart flex items-center justify-center">
      {chart.state === 'waiting' && token.stage !== 'legendary' ? (
        <i aria-hidden className="coin-waiting h-0.5 w-full rounded-[1px]" />
      ) : (
        <span className="flex size-full items-center justify-center rounded-[10px] bg-well text-quiet">
          {t('memecoins.preview.noChart')}
        </span>
      )}
    </div>
  )
}

function Plot({ children, label }: { children: ReactNode; label: string }) {
  return (
    <svg
      aria-label={label}
      className="coin-chart w-full"
      preserveAspectRatio="none"
      role="img"
      viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
    >
      {children}
    </svg>
  )
}

function Moves({
  chart,
  moves,
  token,
}: {
  chart: CoinChartState
  moves: Array<CoinMove>
  token: LaunchpadToken
}) {
  const { t } = useTranslation()
  const peak =
    chart.state === 'ready' ? peakOf(token, chart.chart, chart.at) : null
  const note =
    token.stage === 'legendary'
      ? t('memecoins.preview.sevenDays')
      : peak !== null
        ? t('memecoins.preview.peak', { value: formatWorth(peak) })
        : chart.state === 'ready'
          ? t('memecoins.preview.bars', { length: length(chart.chart.barMs) })
          : null
  const nameOf = ({ id }: CoinMove) => {
    if (id === 'week') return t('memecoins.preview.week')
    if (id !== 'launch') return t(`memecoins.flow.${id}`)
    return moves.length > 2
      ? t('memecoins.preview.launch')
      : t('memecoins.preview.sinceLaunch')
  }
  return (
    // One line. The note at its end is the first thing to go.
    <p className="coin-moves flex flex-wrap items-baseline gap-x-3 overflow-hidden whitespace-nowrap text-quiet">
      {moves.map((move) => (
        <span key={move.id}>
          {nameOf(move)}
          <b className={cn('ml-[5px] font-mono font-medium', toneOf(move))}>
            {formatPercent(move.percent)}
          </b>
        </span>
      ))}
      {note && <span className="ml-auto">{note}</span>}
    </p>
  )
}

/** Rounded first, so that -0.04% is neither a minus nor a red. */
const rounded = (percent: number) => Number(percent.toFixed(1)) || 0

function formatPercent(percent: number): string {
  const shown = rounded(percent)
  const digits = Math.abs(shown) >= 100 || shown === 0 ? 0 : 1
  return `${shown > 0 ? '+' : ''}${shown.toFixed(digits)}%`
}

function toneOf({ percent }: CoinMove): string {
  const shown = rounded(percent)
  return shown > 0 ? 'coin-up' : shown < 0 ? 'coin-down' : ''
}

// ── Who is trading it ────────────────────────────────────────────────

function Trades({ token }: { token: LaunchpadToken }) {
  const { t } = useTranslation()
  const lately = tradedLately(token)
  const traded = lately && (
    <p className="flex items-baseline justify-between gap-2">
      <span className="truncate text-quiet">
        {t('memecoins.preview.tradedIn', {
          window: t(`memecoins.flow.${lately.id}`),
        })}
      </span>
      <b className="font-display text-[1.52em] leading-none font-semibold tracking-[-0.04em] tabular-nums">
        {formatUsd(lately.flow.volumeUsd)}
      </b>
    </p>
  )

  if (token.stage === 'legendary') {
    const { low24hUsd: low, high24hUsd: high } = token.history ?? {}
    return (
      <div className="mt-[11px] rounded-[12px] bg-well px-3 py-[11px]">
        {traded}
        {low && high && high > low && token.priceUsd !== null && (
          <>
            <span
              aria-hidden
              className="relative mx-[5px] mt-3.5 mb-1 block h-1 rounded-[2px] bg-raised"
            >
              <i
                className="coin-slide absolute -top-1 -ml-1.5 size-3 rounded-full bg-foreground"
                style={{
                  left: `${percentOf((token.priceUsd - low) / (high - low))}%`,
                }}
              />
            </span>
            <p className="mt-[7px] flex justify-between gap-2 text-quiet">
              <Small>
                {t('memecoins.preview.low24h', { price: formatPrice(low) })}
              </Small>
              <Small>
                {t('memecoins.preview.high24h', { price: formatPrice(high) })}
              </Small>
            </p>
          </>
        )}
      </div>
    )
  }

  const { buyVolumeUsd: bought = 0, sellVolumeUsd: sold = 0 } =
    lately?.flow ?? {}
  const total = bought + sold
  return (
    <div className="mt-[11px] rounded-[12px] bg-well px-3 pt-[11px] pb-3">
      {traded}
      {total > 0 && (
        <>
          <span aria-hidden className="mt-[9px] flex h-2 gap-0.5">
            <i
              className="coin-slide rounded-[3px] bg-up"
              style={{ flex: Math.max(0.03, bought / total) }}
            />
            <i
              className="coin-slide rounded-[3px] bg-down"
              style={{ flex: Math.max(0.03, sold / total) }}
            />
          </span>
          <p className="mt-[7px] flex justify-between gap-2 font-medium">
            <Small className="text-up">
              {t('memecoins.preview.bought', { value: formatUsd(bought) })}
            </Small>
            <Small className="text-down">
              {t('memecoins.preview.sold', { value: formatUsd(sold) })}
            </Small>
          </p>
        </>
      )}
      <dl className="mt-3 flex justify-between gap-2">
        <Figure label={t('memecoins.stats.liquidity')}>
          {token.liquidityUsd === null ? '?' : formatUsd(token.liquidityUsd)}
        </Figure>
        <Figure label={t('memecoins.stats.holders')}>
          {token.holders === null ? '?' : formatCount(token.holders)}
        </Figure>
        <Figure label={t('memecoins.preview.traders')}>
          {formatCount(lately?.flow.traders ?? 0)}
        </Figure>
      </dl>
    </div>
  )
}

const percentOf = (share: number) =>
  (Math.max(0, Math.min(1, share)) * 100).toFixed(1)

function Small({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'truncate font-mono text-[0.92em] leading-[1.15] tabular-nums',
        className,
      )}
    >
      {children}
    </span>
  )
}

function Figure({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[0.92em] leading-[1.25] text-quiet">
        {label}
      </dt>
      <dd className="mt-0.5 font-display text-[1.12em] leading-none font-semibold tracking-[-0.025em] tabular-nums">
        {children}
      </dd>
    </div>
  )
}

// ── What is wrong with it ────────────────────────────────────────────

function Verdict({
  checking,
  lookAlikes,
  token,
  verdict,
}: {
  checking: boolean
  lookAlikes: LookAlikes | null
  token: LaunchpadToken
  verdict: CoinVerdict
}) {
  const { t } = useTranslation()
  const words = checking
    ? {
        title: t('memecoins.preview.checking'),
        detail: t('memecoins.preview.checkingBody'),
      }
    : verdictWords(t, verdict, token)
  const facts = useFacts(token, lookAlikes)

  return (
    <section
      className="coin-verdict mt-2 flex flex-col"
      data-tone={checking ? 'unknown' : verdict.tone}
    >
      <h4 className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 rounded-t-[12px] px-3 py-[7px]">
        <VerdictIcon
          className="size-[1.44em]"
          tone={checking ? 'unknown' : verdict.tone}
        />
        <span className="min-w-0">
          <b className="coin-verdict-title block font-display text-[1.24em] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
            {words.title}
          </b>
          <span className="mt-0.5 block text-[0.96em] leading-tight font-normal">
            {words.detail}
          </span>
        </span>
      </h4>
      <div className="flex-1 rounded-b-[12px] bg-well p-3 pb-[11px]">
        {verdict.shares && <Bars bars={verdict.shares} />}
        <dl
          className={cn(
            'grid content-start gap-1.5 leading-tight',
            verdict.shares && 'mt-[11px]',
          )}
        >
          {facts.map(({ label, value, bad }) => (
            <div className="flex justify-between gap-2.5" key={label}>
              <dt className="shrink-0 text-quiet">{label}</dt>
              <dd
                className={cn(
                  'text-right font-medium',
                  bad && 'font-semibold text-caution',
                )}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

/** Who holds it, each against the line it should stay under. */
function Bars({ bars }: { bars: Array<HolderBar> }) {
  const { t } = useTranslation()
  return (
    <ul className="flex gap-1.5">
      {bars.map(({ id, share, limit, over }) => (
        <li className="min-w-0 flex-[1_1_auto] basis-0 text-center" key={id}>
          <b
            className={cn(
              'block font-display text-[1.12em] leading-none font-semibold tracking-[-0.02em] tabular-nums',
              over && 'text-caution',
              share === null && 'text-quiet',
            )}
          >
            {share === null ? '?' : formatShare(share)}
          </b>
          <span
            aria-hidden
            className={cn(
              'relative my-1.5 block h-10 overflow-hidden rounded-[7px]',
              share === null ? 'coin-unknown' : 'bg-raised',
            )}
          >
            {share !== null && (
              <>
                <i
                  className={cn(
                    'coin-slide absolute inset-x-0 bottom-0',
                    over ? 'bg-field-gold' : 'coin-share',
                  )}
                  style={{
                    height: `${share > 0 ? Math.max(3, share * 100) : 0}%`,
                  }}
                />
                <i
                  className="coin-limit absolute inset-x-0"
                  style={{ bottom: `${limit * 100}%` }}
                />
              </>
            )}
          </span>
          <span className="block truncate text-[0.92em] leading-[1.15] text-quiet">
            {t(`memecoins.preview.group.${id}`)}
          </span>
        </li>
      ))}
    </ul>
  )
}

type Fact = { label: string; value: string; bad?: boolean }

function useFacts(
  token: LaunchpadToken,
  lookAlikes: LookAlikes | null,
): Array<Fact> {
  const { t } = useTranslation()
  const { audit, history, liquidityUsd } = token
  const facts: Array<Fact> = []

  if (token.stage === 'legendary') {
    const chain = chainNameOf(token)
    if (liquidityUsd !== null && chain) {
      facts.push({
        label: t('memecoins.preview.liquidityOn', { chain }),
        value: formatUsd(liquidityUsd),
      })
    }
    if (history && history.fromHighPercent !== null) {
      facts.push({
        label: t('memecoins.preview.fromHigh'),
        value: formatPercent(history.fromHighPercent),
      })
    }
  } else if (audit && audit.devMints !== null) {
    const { devMints: made, devMigrations: graduated } = audit
    const coins = { count: made, made: formatCount(made) }
    facts.push({
      label: t('memecoins.preview.group.creator'),
      value:
        made <= 1
          ? t('memecoins.preview.firstCoin')
          : graduated === null
            ? t('memecoins.preview.coins', coins)
            : t('memecoins.preview.coinsGraduated', {
                ...coins,
                graduated: formatCount(graduated),
              }),
      bad: isFactory(token) === true,
    })
  }

  if (audit) {
    const { mintAuthorityDisabled: mint, freezeAuthorityDisabled: freeze } =
      audit
    const on = mint === false || freeze === false
    facts.push({
      label: t('memecoins.preview.mintFreeze'),
      value: on
        ? t('memecoins.preview.stillOn')
        : mint && freeze
          ? t('memecoins.preview.bothOff')
          : t('memecoins.unknown'),
      bad: on,
    })
  }

  if (token.stage !== 'legendary') {
    const bots = audit?.botsPercent ?? null
    if (bots !== null) {
      facts.push({
        label: t('memecoins.preview.bots'),
        value: t('memecoins.preview.hold', { share: formatShare(bots) }),
      })
    }
    if (lookAlikes) {
      const { count, first } = lookAlikes
      facts.push({
        label: t('memecoins.preview.lookAlikes'),
        value:
          count === 0
            ? t('memecoins.preview.noLookAlikes')
            : first === null
              ? t('memecoins.preview.lookAlikesHere', { count })
              : first
                ? t('memecoins.preview.lookAlikesAfter', { count })
                : t('memecoins.preview.lookAlikesBefore', { count }),
        bad: first === false,
      })
    }
  }
  return facts
}
