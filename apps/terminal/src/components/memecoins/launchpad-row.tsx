// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One token of a launchpad column.
 *
 * Its picture, its name, what it is worth and who is buying. The whole row
 * opens the chart; the picture, the social links and the bolt sit on top of
 * that link as controls of their own, because a link inside a link is not
 * HTML.
 *
 * On the graduating column the row IS the progress bar: it fills up the way
 * the curve does, and burns brighter for the last tenth.
 */
import { memo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import { motion, useReducedMotion } from 'motion/react'
import {
  AtSign,
  CandlestickChart,
  Globe,
  Send,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import { normalizeInstrumentId } from '@pairlens/shared/market-ref'
import type {
  LaunchpadStage,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

import type { useQuickBuy } from '@/hooks/use-quick-buy'
import {
  ChangeCell,
  FlowPair,
  SocialLink,
  TokenMark,
  formatCount,
  formatMcap,
} from '@/components/memecoins/memecoin-pane-primitives'
import { QuickBuyButton } from '@/components/memecoins/quick-buy'
import {
  MARK_MORPH,
  TokenImageLightbox,
  tokenMarkLayoutId,
} from '@/components/memecoins/token-image-lightbox'
import { track } from '@/lib/analytics-events'
import {
  UNUSUAL_TURNOVER,
  formatTurnoverMultiple,
} from '@/lib/launchpad-turnover'
import { chartLinkProps } from '@/lib/market-ref/link'
import { activeFlow } from '@/lib/memecoins/board-prefs'

/**
 * The venue a token is charted and swapped on, by the chain it lives on.
 *
 * The three launchpad columns are Solana only, so for them this is effectively
 * a constant. Legendary is the reason it is a table: those rows are resolved
 * to whichever chain the coin actually trades deepest on, which is Ethereum
 * for PEPE and Solana for BONK. A chain that is absent here is a chain no
 * connector routes, and its rows render without a link rather than with a
 * dead one.
 */
export const VENUE_BY_CHAIN: Readonly<Record<string, string>> = {
  solana: 'jupiter',
  ethereum: 'ethereum',
  base: 'base',
  arbitrum: 'arbitrum',
  bsc: 'bsc',
  polygon: 'polygon',
}

/** The quote leg a memecoin board trades against. */
const QUOTE = 'USDC'

/** From here to the end of the curve a row burns brighter. */
const NEARLY_THERE = 0.9

/** Two lines, of which everything that does not fit goes, last first. */
const ONE_LINE = 'flex min-w-0 flex-wrap overflow-hidden'

export type LaunchpadRowProps = {
  token: LaunchpadToken
  stage: LaunchpadStage
  /** Already in words: the clock ticks above, and only new words draw. */
  age: string | null
  /** Legendary only, and null until the column has a baseline to measure on. */
  turnover: number | null
  quickBuy: ReturnType<typeof useQuickBuy>
  quickBuySol: number
  /** Too narrow for the figures to sit beside the name. */
  stacked: boolean
}

export const LaunchpadRow = memo(function LaunchpadRow({
  token,
  stage,
  age,
  turnover,
  quickBuy,
  quickBuySol,
  stacked,
}: LaunchpadRowProps) {
  const progress = stage === 'graduating' ? token.curveProgress : null
  const nearly = progress !== null && progress >= NEARLY_THERE

  const worth = token.marketCapUsd ?? token.fdvUsd

  const action = (
    <RowAction quickBuy={quickBuy} quickBuySol={quickBuySol} token={token} />
  )
  const cap = (
    <span className="block font-display text-[14px] leading-[1.15] font-semibold tracking-[-0.02em]">
      {worth && worth >= 1 ? (
        formatMcap(worth)
      ) : (
        <span className="text-muted-foreground">–</span>
      )}
    </span>
  )
  const under =
    stage === 'legendary' ? (
      <ChangeCell
        className="font-mono text-[11.5px] leading-none font-medium"
        percent={token.flow.h24?.priceChangePercent ?? null}
      />
    ) : (
      <FlowPair flow={activeFlow(token, stage)} />
    )

  return (
    <li
      className={cn(
        'group/row relative isolate mb-[3px] grid items-center gap-x-2.5 rounded-[13px] transition-colors hover:bg-(--row-hover,var(--well))',
        stage === 'graduating' && 'px-1.5',
        stacked
          ? 'grid-cols-[44px_minmax(0,1fr)_38px] py-1.5'
          : 'h-[57px] grid-cols-[44px_minmax(0,1fr)_auto_38px]',
      )}
    >
      {progress !== null && (
        <span
          aria-hidden
          className={cn(
            'fill-grow absolute inset-y-0 left-0 -z-10 rounded-[13px]',
            nearly ? 'bg-(--curve-nearly)' : 'bg-(--curve)',
          )}
          style={{ width: `${Math.max(4, progress * 100).toFixed(1)}%` }}
        />
      )}

      <TokenPicture
        className="size-11 rounded-[11px]"
        stage={stage}
        token={token}
      />

      <span className="min-w-0">
        <span className={cn(ONE_LINE, 'h-[19px] items-baseline gap-x-1.5')}>
          <TokenLink stage={stage} token={token}>
            {token.symbol}
          </TokenLink>
          <span className="min-w-0 flex-[1_1_38px] truncate text-[12px] leading-[19px] text-muted-foreground">
            {subnameOf(token)}
          </span>
        </span>
        <span
          className={cn(
            ONE_LINE,
            'mt-0.5 h-4 items-center gap-x-[7px] text-[12px] leading-4 tabular-nums',
            nearly ? 'text-foreground' : 'text-muted-foreground',
          )}
        >
          <Stage
            age={age}
            nearly={nearly}
            stage={stage}
            token={token}
            turnover={turnover}
          />
          <TokenFacts token={token} />
        </span>
      </span>

      {!stacked && (
        <span className="relative flex flex-col items-end gap-[5px] whitespace-nowrap tabular-nums">
          {cap}
          {under}
        </span>
      )}

      {action}

      {stacked && (
        <span className="relative col-span-2 col-start-2 mt-1.5 flex items-center justify-between gap-2 tabular-nums">
          {cap}
          {under}
        </span>
      )}
    </li>
  )
})

/** The bolt where one press can buy, a chart where it can only be looked at. */
export function RowAction({
  quickBuy,
  quickBuySol,
  token,
}: {
  quickBuy: ReturnType<typeof useQuickBuy>
  quickBuySol: number
  token: LaunchpadToken
}) {
  if (token.chain === 'solana') {
    return (
      <QuickBuyButton quickBuy={quickBuy} sol={quickBuySol} token={token} />
    )
  }
  if (!VENUE_BY_CHAIN[token.chain]) return <span />
  return (
    <span
      aria-hidden
      className="relative flex size-[38px] items-center justify-center text-muted-foreground transition-colors group-hover/row:text-foreground"
    >
      <CandlestickChart className="size-4" strokeWidth={2} />
    </span>
  )
}

/** The name, or the launchpad when the name only repeats the ticker. */
export function subnameOf(token: LaunchpadToken): string {
  return token.name && token.name.toUpperCase() !== token.symbol.toUpperCase()
    ? token.name
    : (token.launchpad ?? '')
}

/** The one fact the four columns actually disagree about. */
function Stage({
  age,
  nearly,
  stage,
  token,
  turnover,
}: {
  age: string | null
  nearly: boolean
  stage: LaunchpadStage
  token: LaunchpadToken
  turnover: number | null
}) {
  const { t } = useTranslation()

  if (stage === 'legendary') {
    return <Volume token={token} turnover={turnover} />
  }
  if (stage !== 'graduating') return <span className="shrink-0">{age}</span>
  if (token.curveProgress === null) {
    return <span title={t('memecoins.curveUnknown')}>·</span>
  }
  return (
    <span
      className={cn(
        'shrink-0 font-semibold',
        !nearly && 'text-asset-memecoin-text',
      )}
      title={t('memecoins.columns.curve')}
    >
      {/* The published feed computes the percentage; the fallback
          reconstructs it. Only the reconstruction gets the tilde. */}
      {token.source === 'jupiter-gems' ? '' : '~'}
      {Math.round(token.curveProgress * 100)}%
    </span>
  )
}

/**
 * What a large coin traded today, and against what is usual for its size.
 *
 * Volume without the multiple is unreadable across three orders of market cap:
 * $310M is enormous for a $500M coin and a quiet day for a $14B one.
 */
export function Volume({
  token,
  turnover,
}: {
  token: LaunchpadToken
  turnover: number | null
}) {
  const { t } = useTranslation()
  return (
    <>
      <span className="shrink-0">
        {t('memecoins.row.volume', {
          value: formatMcap(token.flow.h24?.volumeUsd ?? null),
        })}
      </span>
      {turnover !== null && (
        <span
          className={cn(
            'relative z-10 shrink-0',
            turnover >= UNUSUAL_TURNOVER && 'font-semibold text-foreground',
          )}
          title={t('memecoins.columns.turnoverHint')}
        >
          {formatTurnoverMultiple(turnover)}
        </span>
      )}
    </>
  )
}

/** Whether its deployer still holds a key, how many hold it, where it talks. */
function TokenFacts({ token }: { token: LaunchpadToken }) {
  const { t } = useTranslation()
  const audit = token.audit
  // Revoked means BOTH authorities are gone. One revoked and one unknown is
  // unknown, and unknown draws nothing: the mark is a claim, and the safety
  // pane makes the same refusal in words.
  const live =
    audit?.mintAuthorityDisabled === false ||
    audit?.freezeAuthorityDisabled === false
  const revoked =
    audit?.mintAuthorityDisabled === true &&
    audit.freezeAuthorityDisabled === true
  const { telegram, twitter, website } = token.socials

  return (
    <>
      {live && (
        <Fact label={t('memecoins.row.authoritiesLive')}>
          <ShieldAlert className="size-[13px] text-caution" strokeWidth={2.4} />
        </Fact>
      )}
      {token.holders !== null && (
        <Fact label={t('memecoins.stats.holders')}>
          <Users className="size-3" />
          <span className="ml-[3px]">{formatCount(token.holders)}</span>
        </Fact>
      )}
      {!live && revoked && (
        <Fact label={t('memecoins.row.authoritiesRevoked')}>
          <ShieldCheck className="size-[13px]" />
        </Fact>
      )}
      {twitter && (
        <SocialLink
          Icon={AtSign}
          href={twitter}
          label={t('memecoins.row.twitter')}
        />
      )}
      {telegram && (
        <SocialLink
          Icon={Send}
          href={telegram}
          label={t('memecoins.row.telegram')}
        />
      )}
      {website && (
        <SocialLink
          Icon={Globe}
          href={website}
          label={t('memecoins.row.website')}
        />
      )}
    </>
  )
}

function Fact({
  children,
  label,
}: {
  children: React.ReactNode
  label: string
}) {
  return (
    <span
      className="relative z-10 inline-flex shrink-0 items-center"
      title={label}
    >
      {children}
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function tokenChartLink(token: LaunchpadToken) {
  const venue = VENUE_BY_CHAIN[token.chain]
  if (!venue) return null
  return chartLinkProps({
    cls: 'memecoin',
    market: venue,
    id: normalizeInstrumentId('memecoin', `${token.address}-${QUOTE}`),
  })
}

/**
 * The ticker, and the link that covers whatever box it stands in.
 *
 * A token on a chain no connector routes is the ticker alone. That is the
 * honest outcome: DOGE has no contract on any of them.
 */
export function TokenLink({
  children,
  className,
  stage,
  token,
}: {
  children: React.ReactNode
  className?: string
  stage: LaunchpadStage
  token: LaunchpadToken
}) {
  const { t } = useTranslation()
  const link = tokenChartLink(token)
  const look = cn(
    'max-w-full truncate font-display text-[16px] leading-[19px] font-semibold tracking-[-0.03em]',
    className,
  )
  if (!link) return <span className={look}>{children}</span>
  const open = t('memecoins.openChart', { symbol: token.symbol })
  return (
    <Link
      {...link}
      className={cn(
        look,
        'outline-none after:absolute after:inset-0 after:rounded-[13px] focus-visible:after:ring-2 focus-visible:after:ring-ring',
      )}
      onClick={() =>
        track('memecoin_row_opened', { stage, chain: token.chain })
      }
      title={
        token.launchpad
          ? `${open}. ${t('memecoins.row.launchedOn', { launchpad: token.launchpad })}`
          : open
      }
    >
      {children}
    </Link>
  )
}

/**
 * The picture. Bigger than anywhere else in the terminal, because on a
 * memecoin the picture IS the pitch, and a tap opens it at a size the pitch
 * can be judged at. Only a real image is a button: a gradient with two letters
 * has nothing to enlarge.
 *
 * The button is a shared-layout element: the lightbox draws the same
 * `layoutId`, so opening it grows this mark into the 280px image and closing
 * shrinks the image back into the row. Under reduced motion the id is dropped
 * and the lightbox simply fades.
 */
export function TokenPicture({
  className,
  radius = 11,
  stage,
  token,
}: {
  className?: string
  /** A motion value rather than a class, so it stays right mid-morph. */
  radius?: number
  stage: LaunchpadStage
  token: LaunchpadToken
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const reduced = useReducedMotion() ?? false
  const layoutId = reduced ? undefined : tokenMarkLayoutId(stage, token)

  if (!token.iconUrl) {
    return (
      <TokenMark
        address={token.address}
        className={cn('relative text-[14px]', className)}
        iconUrl={null}
        symbol={token.symbol}
      />
    )
  }
  return (
    <>
      <motion.button
        aria-label={t('memecoins.row.viewImage', { symbol: token.symbol })}
        className={cn(
          'relative z-10 shrink-0 cursor-zoom-in overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className,
        )}
        layoutId={layoutId}
        onClick={() => setOpen(true)}
        ref={button}
        style={{ borderRadius: radius }}
        transition={MARK_MORPH}
        type="button"
        whileHover={{ scale: 1.06 }}
      >
        <TokenMark
          address={token.address}
          className="size-full rounded-none text-[14px]"
          iconUrl={token.iconUrl}
          symbol={token.symbol}
        />
      </motion.button>
      <TokenImageLightbox
        chartLink={tokenChartLink(token)}
        layoutId={layoutId}
        onClose={() => setOpen(false)}
        onOpenChart={() =>
          track('memecoin_row_opened', { stage, chain: token.chain })
        }
        open={open}
        returnFocusTo={button}
        token={token}
      />
    </>
  )
}
