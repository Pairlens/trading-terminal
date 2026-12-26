// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The three largest, on blocks sized by what they are worth.
 *
 * Only while the column runs by market cap: a crown on whichever coin a
 * trader's own order happens to put first would say something untrue.
 */
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

import type { useQuickBuy } from '@/hooks/use-quick-buy'
import {
  TokenLink,
  TokenPicture,
  Volume,
  subnameOf,
} from '@/components/memecoins/launchpad-row'
import {
  ChangeCell,
  formatMcap,
} from '@/components/memecoins/memecoin-pane-primitives'
import { QuickBuyButton } from '@/components/memecoins/quick-buy'
import {
  UNUSUAL_TURNOVER,
  formatTurnoverMultiple,
} from '@/lib/launchpad-turnover'
import { coinKey } from '@/lib/memecoins/coin-key'

type BlockProps = {
  token: LaunchpadToken
  turnover: number | null
}

export function LegendaryTop({
  quickBuy,
  quickBuySol,
  tokens,
  turnoverOf,
}: {
  quickBuy: ReturnType<typeof useQuickBuy>
  quickBuySol: number
  /** The first three, largest first. */
  tokens: Array<LaunchpadToken>
  turnoverOf: (token: LaunchpadToken) => number | null
}) {
  const [first, ...next] = tokens
  return (
    <>
      <King
        quickBuy={quickBuy}
        quickBuySol={quickBuySol}
        token={first}
        turnover={turnoverOf(first)}
      />
      <div className="mt-2 mb-[9px] grid grid-cols-2 gap-2">
        {next.map((token) => (
          <RunnerUp
            key={token.address}
            token={token}
            turnover={turnoverOf(token)}
          />
        ))}
      </div>
    </>
  )
}

function King({
  quickBuy,
  quickBuySol,
  token,
  turnover,
}: BlockProps & {
  quickBuy: ReturnType<typeof useQuickBuy>
  quickBuySol: number
}) {
  const { t } = useTranslation()
  const cap = formatMcap(token.marketCapUsd ?? token.fdvUsd)
  const change = token.flow.h24?.priceChangePercent ?? null
  const volume = token.flow.h24?.volumeUsd ?? null

  return (
    <article
      className="king group/row relative flex h-[clamp(196px,77cqw,260px)] flex-col rounded-[16px] bg-field-magenta p-4 text-ink"
      data-coin={coinKey(token)}
      data-coin-block=""
    >
      <TokenLink
        className="self-start pr-28 text-[clamp(24px,11cqw,38px)] leading-none tracking-[-0.05em]"
        stage="legendary"
        token={token}
      >
        {token.symbol}
      </TokenLink>
      <span className="mt-1 truncate pr-28 text-[14px]">
        {subnameOf(token)}
      </span>

      <span className="king-picture absolute top-[15px] right-[15px] size-[clamp(72px,33cqw,112px)]">
        <TokenPicture
          className="size-full bg-white"
          radius={56}
          stage="legendary"
          token={token}
        />
        <Crown />
      </span>

      <span
        className="mt-auto -ml-[0.04em] font-display leading-[0.9] font-semibold tracking-[-0.065em] whitespace-nowrap tabular-nums"
        style={{ fontSize: fitted(cap, '100cqw - 32px', 84) }}
      >
        {cap}
      </span>
      <span className="mt-3 flex items-center gap-[9px] text-[13px] whitespace-nowrap tabular-nums">
        {change !== null && (
          <span className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-pick bg-ink pr-[9px] pl-[7px] font-display text-[14px] leading-none font-semibold text-cream">
            {change >= 0 ? (
              <ArrowUp aria-hidden className="size-[13px]" strokeWidth={3} />
            ) : (
              <ArrowDown aria-hidden className="size-[13px]" strokeWidth={3} />
            )}
            <span className="sr-only">{change >= 0 ? '+' : '-'}</span>
            {Math.abs(change).toFixed(1)}%
          </span>
        )}
        {volume !== null && (
          <span className="min-w-0 truncate">
            {t('memecoins.row.traded24h', { value: formatMcap(volume) })}
          </span>
        )}
        {turnover !== null && (
          <span
            className={cn(
              'relative z-10 shrink-0',
              turnover >= UNUSUAL_TURNOVER && 'font-bold',
            )}
            title={t('memecoins.columns.turnoverHint')}
          >
            {formatTurnoverMultiple(turnover)}
          </span>
        )}
        {token.chain === 'solana' && (
          <QuickBuyButton
            className="ml-auto bg-ink text-cream"
            quickBuy={quickBuy}
            sol={quickBuySol}
            token={token}
          />
        )}
      </span>
    </article>
  )
}

function RunnerUp({ token, turnover }: BlockProps) {
  const cap = formatMcap(token.marketCapUsd ?? token.fdvUsd)
  return (
    <article
      className="group/row relative min-w-0 rounded-board bg-(--curve-nearly) p-3"
      data-coin={coinKey(token)}
      data-coin-block=""
    >
      <div className="flex items-center gap-[9px]">
        <TokenPicture
          className="size-10"
          radius={20}
          stage="legendary"
          token={token}
        />
        <div className="flex min-w-0 flex-col items-start">
          <TokenLink
            className="text-[18px] leading-[1.1] tracking-[-0.04em]"
            stage="legendary"
            token={token}
          >
            {token.symbol}
          </TokenLink>
          <span className="max-w-full truncate text-[12px] leading-snug">
            {subnameOf(token)}
          </span>
        </div>
      </div>
      <p
        className="mt-3 font-display leading-none font-semibold tracking-[-0.055em] whitespace-nowrap tabular-nums"
        style={{ fontSize: fitted(cap, '50cqw - 28px', 38) }}
      >
        {cap}
      </p>
      <p className="mt-[7px] flex h-4 flex-wrap items-center gap-x-2 overflow-hidden text-[12px] leading-4 tabular-nums">
        {/* No green or red on this tint: the sign says it. */}
        <ChangeCell
          className="font-mono text-[13px] font-semibold text-foreground"
          percent={token.flow.h24?.priceChangePercent ?? null}
        />
        <Volume token={token} turnover={turnover} />
      </p>
    </article>
  )
}

/** As large as the number of characters allows. */
function fitted(text: string, room: string, most: number): string {
  return `min(${most}px, calc((${room}) / ${(text.length * 0.55).toFixed(2)}))`
}

function Crown() {
  return (
    <svg
      aria-hidden
      className="crown pointer-events-none absolute z-10"
      viewBox="-6 -8 76 66"
    >
      <g
        fill="var(--cream)"
        stroke="var(--cream)"
        strokeLinejoin="round"
        strokeWidth="11"
      >
        <CrownShape />
      </g>
      <g
        fill="var(--field-gold)"
        stroke="var(--field-gold)"
        strokeLinejoin="round"
        strokeWidth="3"
      >
        <CrownShape />
      </g>
      <path
        d="M10 38.5H54"
        stroke="var(--ink)"
        strokeLinecap="round"
        strokeWidth="3"
      />
    </svg>
  )
}

function CrownShape() {
  return (
    <>
      <path d="M9 45L4 15L20 27L32 7L44 27L60 15L55 45Z" />
      <circle cx="4" cy="13" r="3" />
      <circle cx="32" cy="5" r="3" />
      <circle cx="60" cy="13" r="3" />
    </>
  )
}
