// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One line of the results: its picture, its name, and the two or three facts
 * that tell it apart from the line above.
 *
 * The current line draws no ground of its own. It stands on the block that
 * moves behind it (`search-list.tsx`), so everything here only has to know
 * that it is on colour, and turns ink.
 */
import { memo } from 'react'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import { ResultFace, pairWords, resultName } from './result-look'
import type { MatchRanges, PairResult } from './omni-search-types'
import type { SearchResult } from './result-look'
import type { SearchPrice, SearchPrices } from './use-search-prices'
import { TokenIdentityBadge } from '@/components/pair-picker/token-identity-badge'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { formatBookPrice } from '@/lib/format-price'
import { entryToInstrumentRef } from '@/lib/market-ref/entry'
import { formatMove } from '@/lib/format-move'

const QUIET = 'text-[13px] text-muted-foreground group-data-on/row:text-ink'
const MATCH =
  'underline decoration-[2.5px] underline-offset-4 decoration-field-gold group-data-on/row:decoration-ink'

export const ResultRow = memo(function ResultRow({
  result,
  query,
  on,
  prices,
}: {
  result: SearchResult
  query: string
  on: boolean
  prices: SearchPrices
}) {
  return (
    <>
      <ResultFace result={result} on={on} />
      <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
        <Name result={result} query={query} />
        <Aside result={result} query={query} />
      </span>
      <End result={result} prices={prices} />
    </>
  )
})

const NAME =
  'min-w-0 truncate font-display text-[17px] font-semibold tracking-tight'

function Name({ result, query }: { result: SearchResult; query: string }) {
  const name = resultName(result)
  // The name keeps its place and the words beside it give way, except where a
  // whole sentence is the name.
  const keeps = !['ask', 'action'].includes(result.type)
  return (
    <b className={cn(NAME, keeps && 'max-w-[65%] shrink-0')} title={name}>
      {'matchRanges' in result && result.matchRanges ? (
        <Ranges text={name} ranges={result.matchRanges} />
      ) : result.type === 'pair' ? (
        <Marked text={name} query={query} />
      ) : (
        name
      )}
    </b>
  )
}

function Aside({ result, query }: { result: SearchResult; query: string }) {
  const { t } = useTranslation()
  let text: string | undefined
  switch (result.type) {
    case 'pair':
      return (
        <span className={cn(QUIET, 'min-w-0 truncate')}>
          <Marked text={pairWords(result.pair).aside} query={query} />
        </span>
      )
    case 'market': {
      const cls = result.assetClass
      const visual = cls ? venueClassVisual(cls) : null
      text = visual ? t(visual.nameKey) : undefined
      break
    }
    case 'workspace':
    case 'workflow':
      text = result.description
      break
    case 'indicator':
      text = result.group
  }
  return text ? (
    <span className={cn(QUIET, 'min-w-0 truncate')}>{text}</span>
  ) : null
}

/** The venue's class, in the words the rest of the terminal uses for it. */
export function venueClassVisual(assetClass: string) {
  return assetClassVisual(
    entryToInstrumentRef({ symbol: 'BTC-USDT', assetClass }).cls,
  )
}

function End({
  result,
  prices,
}: {
  result: SearchResult
  prices: SearchPrices
}) {
  const { t } = useTranslation()
  switch (result.type) {
    case 'pair':
      return <PairEnd result={result} price={prices.priceOf(result.pair)} />
    case 'market':
      return (
        <span className={QUIET}>
          {result.isActive
            ? t('search.youAreHere')
            : result.desktopOnly
              ? t('search.desktopApp')
              : t('search.switchMarket')}
        </span>
      )
    case 'indicator':
      return <span className={QUIET}>{t('search.addIndicator')}</span>
    case 'pane':
      return <span className={QUIET}>{t('search.addPane')}</span>
    case 'plugin':
      return (
        <span className={QUIET}>
          {result.enabled ? t('search.pluginOn') : t('search.pluginOff')}
        </span>
      )
    case 'page':
    case 'action':
      return result.shortcut ? (
        <Kbd className="group-data-on/row:[&_kbd]:bg-ink group-data-on/row:[&_kbd]:text-cream group-data-on/row:[&_kbd]:shadow-none">
          {result.shortcut}
        </Kbd>
      ) : null
    default:
      return null
  }
}

function PairEnd({
  result,
  price,
}: {
  result: PairResult
  price: SearchPrice
}) {
  const { t } = useTranslation()
  const { pair, isWatched } = result
  const visual = assetClassVisual(entryToInstrumentRef(pair).cls)
  return (
    <>
      {isWatched && (
        <Star
          aria-label={t('search.watched')}
          className="size-3.5 shrink-0 fill-caution text-caution group-data-on/row:fill-ink group-data-on/row:text-ink"
        />
      )}
      {/* Two rows can share every word but the side they are on. */}
      {pair.predictionMarketId && pair.outcome && (
        <span className="max-w-24 truncate text-[13px] font-medium">
          {pair.outcome}
        </span>
      )}
      <span
        className={cn(
          'text-[12.5px] font-medium group-data-on/row:text-ink',
          visual.text,
        )}
      >
        {t(visual.labelKey)}
      </span>
      {/* It is the chain and the contract that separate eight rows reading
          the same ticker, so a token shows those where a pair has a price. */}
      <span className="group-data-on/row:[&>*]:bg-ink/12 group-data-on/row:[&>*]:text-ink">
        <TokenIdentityBadge entry={pair} />
      </span>
      {price === 'waiting' ? (
        <>
          <Bar className="ml-auto w-14" box="w-[92px]" />
          <Bar className="ml-auto w-11" box="w-[62px]" />
        </>
      ) : price ? (
        <>
          <span className="w-[92px] text-right font-mono text-[13px] font-medium tabular-nums">
            {formatBookPrice(price.price)}
          </span>
          <span
            className={cn(
              'w-[62px] text-right font-mono text-[13px] font-medium tabular-nums group-data-on/row:text-ink',
              price.change24h > 0
                ? 'text-up-text'
                : price.change24h < 0
                  ? 'text-down-text'
                  : 'text-muted-foreground',
            )}
          >
            {formatMove(price.change24h)}
          </span>
        </>
      ) : null}
    </>
  )
}

function Bar({ className, box }: { className: string; box: string }) {
  return (
    <span className={cn('flex items-center', box)}>
      <i
        className={cn(
          'search-bar h-[9px] rounded-[3px] bg-foreground/17 group-data-on/row:bg-ink/30',
          className,
        )}
      />
    </span>
  )
}

/** The letters that were typed, where they stand in the name. */
export function Marked({
  text,
  query,
  className,
}: {
  text: string
  query: string
  /** How the letters are marked, when not the way a row marks them. */
  className?: string
}) {
  const needle = query.trim().replace(/[\s/]+/g, '-')
  const at = needle ? text.toLowerCase().indexOf(needle.toLowerCase()) : -1
  return at < 0 ? (
    <>{text}</>
  ) : (
    <Ranges
      className={className}
      text={text}
      ranges={[[at, at + needle.length]]}
    />
  )
}

function Ranges({
  text,
  ranges,
  className = MATCH,
}: {
  text: string
  ranges: MatchRanges
  className?: string
}) {
  const parts: Array<React.ReactNode> = []
  let cursor = 0
  ranges.forEach(([start, end], i) => {
    if (start > cursor) parts.push(text.slice(cursor, start))
    parts.push(
      <span key={i} className={className}>
        {text.slice(start, end)}
      </span>,
    )
    cursor = end
  })
  parts.push(text.slice(cursor))
  return <>{parts}</>
}
