// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { Gem, Vote } from 'lucide-react'
import { cn } from '@pairlens/ui'

import { isTokenAddress } from '@pairlens/shared/market-ref'

import type { PredictionOutcomeEntry } from '@/stores/prediction-directory-store'
import { useSymbolLogo } from '@/hooks/use-symbol-logo'
import { chainAbbr, tokenTicker } from '@/lib/dex/token-label'
import { useNftDirectoryEntry } from '@/stores/nft-directory-store'
import { perpTicker } from '@/lib/pairs'
import { useDisplayTokenByAddress } from '@/stores/token-directory-store'
import {
  binarySideOf,
  predictionTicker,
  shortenId,
} from '@/lib/predictions/event-labels'
import {
  isPredictionEventEntry,
  usePredictionPin,
} from '@/stores/prediction-directory-store'

const SIZE_CLASSES = {
  // `xs` is the top bar's: a 16px mark inside a 28px chip, so the pair reads
  // as one control rather than as a badge with a word beside it.
  xs: 'size-4 text-[8px]',
  sm: 'size-7 text-[10px]',
  md: 'size-9 text-xs',
  lg: 'size-11 text-sm',
} as const

/**
 * What a logo stands on. A company's is often dark ink on nothing, which on a
 * dark board is not there at all; a coin's brings its own disc.
 */
export function logoPlate(assetClass: string | undefined): string {
  return assetClass === 'stocks' ? 'bg-white' : ''
}

type PairAvatarProps = {
  base: string
  logoUrl?: string | null
  assetClass?: string
  /** Chain of a token leg, when the caller knows it. Sharpens the pin lookup. */
  market?: string
  size?: keyof typeof SIZE_CLASSES
  className?: string
}

export function PairAvatar({
  base,
  logoUrl: logoUrlProp,
  assetClass,
  market,
  size = 'md',
  className,
}: PairAvatarProps) {
  // A DEX leg arrives as a contract address, which resolves to no logo and
  // initials the reader cannot use ("0XD"). The directory knows what the row
  // that opened this pair called it, and USDT has a logo where its address
  // does not.
  const pinned = useDisplayTokenByAddress(
    isTokenAddress(base) ? base : undefined,
    market,
  )
  const ticker = tokenTicker(base, pinned).label
  // Whoever was told where the logo is does not ask for it again.
  const resolvedUrl = useSymbolLogo(logoUrlProp ? '' : ticker, assetClass)
  const logoUrl = logoUrlProp || resolvedUrl
  const [imgError, setImgError] = useState(false)

  const showLogo = logoUrl && !imgError

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        SIZE_CLASSES[size],
        // No logo yet: the ticker on a plain key. Colours here would read as
        // an asset class, or as money moving.
        showLogo ? 'overflow-hidden' : 'bg-key text-foreground',
        className,
      )}
    >
      {showLogo ? (
        <img
          src={logoUrl}
          alt={ticker}
          className={cn('size-full object-cover', logoPlate(assetClass))}
          onError={() => setImgError(true)}
        />
      ) : (
        ticker.slice(0, 3)
      )}
    </span>
  )
}

type PairSymbolProps = {
  symbol: string
  className?: string
  /**
   * Known asset class, when the caller has one. Only an escape hatch for a
   * prediction row that has not been pinned yet — the directory answers for
   * every row the user has actually seen.
   */
  assetClass?: string
  /**
   * The venue this ticker is bound to. Two jobs on a DEX pair, both optional:
   * it makes the token lookup exact rather than merely unambiguous, and it
   * appends the chain (`WETH-USDC` `BASE`) so two chains' rows in one list are
   * told apart. Pass it on any surface that lists more than one chain; leave
   * it off where the chain is already on screen — the chart header carries a
   * `DEX · Ethereum` badge, the search rows carry `TokenIdentityBadge`, and
   * saying it twice costs width this row does not have.
   */
  market?: string
}

/**
 * The one place a market's ticker is rendered.
 *
 * Three shapes behind one component. A CEX pair is `BASE-QUOTE` and gets the
 * split treatment. A prediction EVENT — which is what a prediction pair is —
 * has no ticker at all: its routing key is a venue event id, so it renders as
 * the question and elides rather than overflowing. A prediction OUTCOME, which
 * still turns up on a position row and in a fill, renders as subject + side.
 * Every ticker slot in the terminal goes through here, which is what keeps a
 * prediction from breaking a layout built for six characters.
 *
 * The directory read happens HERE rather than in a branch component, and that
 * is a deliberate change: a Polymarket event id is a bare number and a Kalshi
 * event ticker has two segments, so the old shape test ("three segments or the
 * caller told us") could not recognize a prediction pair at all. One zustand
 * selector per row is the price of that, paid against a store that only writes
 * when something is pinned.
 */
export function PairSymbol({
  symbol,
  className,
  assetClass,
  market,
}: PairSymbolProps) {
  const pinned = usePredictionPin(symbol)

  if (pinned && isPredictionEventEntry(pinned)) {
    return (
      <span className={cn('min-w-0 truncate', className)} title={pinned.title}>
        {pinned.title || shortenId(symbol)}
      </span>
    )
  }

  if (pinned)
    return (
      <OutcomeSymbol entry={pinned} symbol={symbol} className={className} />
    )

  // Nothing pinned. A three-segment key that nothing pinned is a futures key
  // (`BTC-USDT-USDT`) or a DEX one, so it keeps reading the way it always has;
  // only a caller that KNOWS the class gets the shortened-id treatment.
  if (assetClass === 'prediction') {
    return (
      <span className={cn('truncate', className)} title={symbol}>
        {shortenId(symbol)}
      </span>
    )
  }
  return (
    <PlainSymbol
      symbol={symbol}
      label={assetClass === 'perp' ? perpTicker(symbol) : symbol}
      className={className}
      market={market}
    />
  )
}

/**
 * `BASE-QUOTE`, where the base may have arrived as a contract address.
 *
 * The split stays on the FIRST dash. A caller that knows it holds a perp gets
 * `BTC-USDT` (`perpTicker`); one that does not keeps the whole key, because
 * nothing beside it says the row is a contract.
 */
function PlainSymbol({
  symbol,
  label: text,
  className,
  market,
}: PairSymbolProps & { label: string }) {
  const idx = text.indexOf('-')
  const rawBase = idx === -1 ? text : text.slice(0, idx)
  const quote = idx === -1 ? '' : text.slice(idx + 1)
  // Called for every ticker in the terminal, so the guard is the address test:
  // a CEX base never reaches the store at all.
  const pinned = useDisplayTokenByAddress(
    isTokenAddress(rawBase) ? rawBase : undefined,
    market,
  )
  const collection = useNftDirectoryEntry(
    isTokenAddress(rawBase) ? market : undefined,
    symbol,
  )
  const { label, isAddress } = tokenTicker(rawBase, pinned)
  // A collection is a contract too, and what it is called is its name.
  if (collection)
    return (
      <span className={cn('truncate', className)} title={collection.name}>
        {collection.name}
      </span>
    )
  // Only ever set for a token leg, and only when the caller asked for it.
  // `BONK-SOL` already says Solana, and a second SOL beside it reads as a typo.
  const abbr = isTokenAddress(rawBase) ? chainAbbr(market) : null
  const chain = abbr === quote ? null : abbr

  // `truncate` on both arms, `min-w-0` from the caller, and the full key in a
  // `title`: a DEX pair opened from a link carries the raw mint address as its
  // base leg, and an untruncated one ran 480px through the header controls
  // beside it. The other two arms already do exactly this.
  if (idx === -1)
    return (
      <span className={cn('truncate', className)} title={symbol}>
        {label}
        {chain ? <ChainSuffix abbr={chain} /> : null}
      </span>
    )
  return (
    <span
      className={cn('truncate font-mono font-semibold', className)}
      title={symbol}
    >
      {/* An unresolved address is still an address: the lighter weight says
          it is a fallback rather than a ticker somebody chose. */}
      <span className={cn(isAddress && 'font-normal')}>{label}</span>
      <span className="font-normal text-muted-foreground">-{quote}</span>
      {chain ? <ChainSuffix abbr={chain} /> : null}
    </span>
  )
}

/** `BASE` — the chain, small and muted, never competing with the ticker. */
function ChainSuffix({ abbr }: { abbr: string }) {
  return (
    <span className="ml-1 font-normal text-[0.8em] text-muted-foreground">
      {abbr}
    </span>
  )
}

function OutcomeSymbol({
  entry,
  symbol,
  className,
}: {
  entry: PredictionOutcomeEntry
  symbol: string
  className?: string
}) {
  const { subject, outcome, full } = predictionTicker(entry, symbol)
  const side = binarySideOf(outcome)
  return (
    // `min-w-0` on the row is the caller's job; `truncate` here is what turns
    // a long subject into an ellipsis instead of an overflow.
    <span
      className={cn('flex min-w-0 items-baseline gap-1', className)}
      title={full}
    >
      <span className="truncate font-medium">{subject}</span>
      <span
        className={cn(
          'shrink-0 font-mono text-[0.85em]',
          side === 'yes' && 'text-up',
          side === 'no' && 'text-down',
          side === null && 'text-muted-foreground',
        )}
      >
        {outcome}
      </span>
    </span>
  )
}

type PairLogoProps = {
  base: string
  assetClass?: string
  /** Chain of a token base leg, when the caller knows it. */
  market?: string
  size?: keyof typeof SIZE_CLASSES
  className?: string
  /** Prediction rows only: the event's own artwork, when the venue has one. */
  imageUrl?: string | null
}

/**
 * The mark of a pair in a list: the thing being traded, on its own. What it is
 * priced in is written in the pair beside it.
 */
export function PairLogo({
  base,
  assetClass,
  market,
  size = 'md',
  className,
  imageUrl,
}: PairLogoProps) {
  // A prediction outcome has no base and no quote — callers reach it by
  // splitting the routing key, which on Polymarket yields the first and second
  // words of an event slug. Two avatars lettered "DEM" and "PRE" say nothing;
  // one event thumbnail, or the class icon, says what this is.
  if (assetClass === 'prediction') {
    return (
      <PredictionAvatar
        className={className}
        imageUrl={imageUrl}
        size={size}
        title={base}
      />
    )
  }
  // A collection has a picture of its own, and no quote to put over it.
  if (assetClass === 'nft') {
    return (
      <CollectionAvatar
        className={className}
        contract={base}
        market={market}
        size={size}
      />
    )
  }
  return (
    <PairAvatar
      base={base}
      assetClass={assetClass}
      className={className}
      market={market}
      size={size}
    />
  )
}

/** A collection's own picture, or the class mark until one is known. */
export function CollectionAvatar({
  contract,
  market,
  size = 'md',
  className,
}: {
  contract: string
  market?: string
  size?: keyof typeof SIZE_CLASSES
  className?: string
}) {
  const entry = useNftDirectoryEntry(market, contract)
  const [failed, setFailed] = useState<string | null>(null)
  const src = entry?.imageUrl
  const show = src !== undefined && failed !== src
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-pick',
        SIZE_CLASSES[size],
        !show && 'bg-asset-nft text-asset-nft-foreground [&>svg]:size-[55%]',
        className,
      )}
    >
      {show ? (
        <img
          alt=""
          className="size-full object-cover"
          onError={() => setFailed(src)}
          src={src}
        />
      ) : (
        <Gem aria-hidden strokeWidth={2} />
      )}
    </span>
  )
}

export function PredictionAvatar({
  imageUrl,
  size = 'md',
  className,
  title,
}: {
  imageUrl?: string | null
  size?: keyof typeof SIZE_CLASSES
  className?: string
  title?: string
}) {
  const [imgError, setImgError] = useState(false)
  const showImage = Boolean(imageUrl) && !imgError

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md',
        SIZE_CLASSES[size],
        showImage
          ? 'overflow-hidden'
          : 'bg-primary/10 text-primary [&>svg]:size-[55%]',
        className,
      )}
      title={title}
    >
      {showImage ? (
        <img
          src={imageUrl as string}
          alt=""
          className="size-full object-cover"
          onError={() => setImgError(true)}
        />
      ) : (
        <Vote />
      )}
    </span>
  )
}
