// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One pair that can be compared, or that already is: then the whole row wears
 * the colour of its line.
 */
import { Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { coinName } from '@pairlens/plugins/catalog'
import { cn } from '@pairlens/ui'
import type { CSSProperties } from 'react'

import type { CompareOffer } from './use-compare-offers'
import type { SearchPrice } from '@/components/omni-search/use-search-prices'
import {
  SourceLogo,
  useSourceNames,
} from '@/components/omni-search/search-sources'
import { PairLogo } from '@/components/pair-picker/pair-avatar'
import {
  isPredictionEntry,
  predictionQuestionOf,
} from '@/components/pair-picker/pair-picker-data'
import { TokenIdentityBadge } from '@/components/pair-picker/token-identity-badge'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { formatMove, moveClass } from '@/lib/format-move'
import { formatBookPrice, formatPredictionPrice } from '@/lib/format-price'

export function CompareRow({
  offer,
  index,
  color,
  nextColor,
  current,
  elsewhere,
  named,
  price,
  onPoint,
  onPress,
}: {
  offer: CompareOffer
  index: number
  /** Of its line on the chart. Null while it is not there. */
  color: string | null
  /** What the next line is going to wear. */
  nextColor: string
  current: boolean
  /** Its candles come from another venue than the chart's. */
  elsewhere: boolean
  /** Kinds are mixed in this list, so a row that is no coin says what it is. */
  named: boolean
  price: SearchPrice
  onPoint: () => void
  onPress: () => void
}) {
  const { entry, cls, market, answer } = offer
  const on = color !== null
  return (
    <div
      role="option"
      aria-selected={on}
      data-row={index}
      data-on={on || undefined}
      data-at={current || undefined}
      className="compare-row"
      style={{ '--line': color ?? nextColor } as CSSProperties}
      onPointerMove={(event) => {
        if (event.pointerType !== 'touch') onPoint()
      }}
      // Pressing one leaves the hand on the search, ready for the next.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      <span className="compare-row-logo">
        <PairLogo
          assetClass={entry.assetClass}
          base={entry.base}
          market={entry.chain ?? market}
          size="sm"
        />
        <span aria-hidden className="compare-row-mark">
          {on ? <X /> : <Plus />}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="compare-row-name">
          <Ticker offer={offer} />
          {named && cls !== 'spot' && !answer ? (
            <ClassName cls={cls} on={on} />
          ) : null}
        </span>
        <span className="compare-row-note">
          <Note elsewhere={elsewhere} offer={offer} />
          {elsewhere ? <Venue market={market} /> : null}
        </span>
      </span>
      {answer ? (
        <span className="compare-row-price">
          {answer.chance === null ? '' : formatPredictionPrice(answer.chance)}
        </span>
      ) : (
        <Price on={on} price={price} />
      )}
    </div>
  )
}

/** "BTC" and, smaller, what it is priced in. An answer is its own words. */
function Ticker({ offer: { answer, entry, cls } }: { offer: CompareOffer }) {
  if (answer) return <span className="truncate">{answer.label}</span>
  if (isPredictionEntry(entry)) {
    return <span className="truncate">{predictionQuestionOf(entry)}</span>
  }
  if (cls === 'nft') return <span className="truncate">{entry.name}</span>
  return (
    <span className="truncate">
      {entry.base}
      {entry.quote && cls !== 'stocks' ? <i>/{entry.quote}</i> : null}
    </span>
  )
}

function Note({
  offer: { answer, cls, entry },
  elsewhere,
}: {
  offer: CompareOffer
  elsewhere: boolean
}) {
  if (entry.chain && entry.address) return <TokenIdentityBadge entry={entry} />
  if (answer || isPredictionEntry(entry)) {
    return <span className="truncate">{entry.outcome}</span>
  }
  // "ETH perpetual" under "ETH/USDT Perp" says the same again.
  const name = cls === 'perp' ? coinName(entry.base) : entry.name
  // "BTC" under "BTC" neither, and beside a venue it reads as part of it.
  if (!name || (elsewhere && name === entry.base)) return null
  return <span className="truncate">{name}</span>
}

function ClassName({ cls, on }: { cls: CompareOffer['cls']; on: boolean }) {
  const { t } = useTranslation()
  const { labelKey, text } = assetClassVisual(cls)
  return <em className={on ? undefined : text}>{t(labelKey)}</em>
}

function Venue({ market }: { market: string }) {
  const nameOf = useSourceNames()
  return (
    <span className="flex min-w-0 shrink-0 items-center gap-1">
      <SourceLogo id={market} className="size-3.5 text-[8px]" />
      {nameOf(market)}
    </span>
  )
}

function Price({ on, price }: { on: boolean; price: SearchPrice }) {
  if (price === null || price === 'waiting') return null
  return (
    <span className="compare-row-price">
      {formatBookPrice(price.price)}
      <span className={cn(!on && moveClass(price.change24h))}>
        {formatMove(price.change24h)}
      </span>
    </span>
  )
}
