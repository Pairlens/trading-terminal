// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A coin: is it a real move, and where can I trade it. */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { TopCoin } from '@pairlens/shared/instrument-types'

import type { Comparison } from '@/components/movers-preview/kit'
import type { CoinVenue, CoinWarning } from '@/lib/movers-preview/coin'
import {
  CompareBars,
  Facts,
  Foot,
  Head,
  Moves,
  PriceLine,
  Verdict,
  Well,
  shareText,
  sizeText,
  useVenueName,
  wayOf,
} from '@/components/movers-preview/kit'
import { VenueRows, useAbsence } from '@/components/movers-preview/venue-rows'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useBulkTickers } from '@/hooks/use-bulk-ticker-quotes'
import { useRested } from '@/hooks/use-mover-preview'
import { useSectorMembership } from '@/hooks/use-sector-membership'
import { useSparkline } from '@/hooks/use-sparkline'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'
import { judgeCoin, venuesToShow } from '@/lib/movers-preview/coin'
import { entryToInstrumentRef } from '@/lib/market-ref/entry'
import { summarizeSectors } from '@/lib/sector-stats'
import { medianTurnover, turnover } from '@/lib/spot-movers'
import { summarizeMarket } from '@/lib/spot-market-stats'

export function CoinCard({
  chosen,
  coin,
  opens,
  venues,
}: {
  /** The exchange in use. */
  chosen: string
  coin: TopCoin
  /** Where a click on the row goes. */
  opens: { market: string; pair: string }
  /** The exchanges that list it, busiest first. */
  venues: ReadonlyArray<CoinVenue>
}) {
  const { t } = useTranslation()
  const nameOf = useVenueName()
  const { settled, snapshots } = useBulkTickers()
  const { context, sector, times } = useContextOf(coin)
  const { values, state } = useSparkline(
    opens.market,
    opens.pair,
    useRested(coin.symbol),
  )
  const answered = snapshots.some(({ market }) => market === chosen)
  const absent = useAbsence(chosen, venues, answered)

  const change = coin.percentChange24h
  const verdict = judgeCoin({
    change,
    marketChange: context.market,
    sectorChange: sector?.change ?? null,
    times,
    venues,
    volume: coin.volume24h || null,
  })
  const [first, second] = verdict.warnings
  const between =
    first?.kind === 'disagree'
      ? { low: first.low.price, high: first.high.price }
      : undefined
  const little = verdict.warnings.some(({ kind }) => kind === 'little')

  const titleOf = (warning: CoinWarning): string =>
    t(`movers.preview.coin.${warning.kind}`)
  const detailOf = (warning: CoinWarning): string => {
    switch (warning.kind) {
      case 'disagree':
        return t('movers.preview.coin.disagreeBody', {
          low: formatPrice(warning.low.price),
          lowVenue: nameOf(warning.low.market),
          high: formatPrice(warning.high.price),
          highVenue: nameOf(warning.high.market),
        })
      case 'little':
        return t('movers.preview.coin.littleBody', {
          times: timesText(warning.times),
        })
      case 'oneVenue':
        return t('movers.preview.coin.oneVenueBody', {
          share: shareText(warning.share),
          venue: nameOf(warning.market),
        })
      case 'deserted':
        return t('movers.preview.coin.desertedBody', {
          value: formatCompactUsd(warning.volume),
          venue: nameOf(warning.market),
        })
    }
  }
  const marketSays =
    context.market === null
      ? ''
      : t(`movers.preview.coin.market.${wayOf(context.market)}`, {
          percent: sizeText(context.market),
        })

  const [title, detail] =
    verdict.tone === 'unknown'
      ? settled
        ? [t('movers.preview.unknown'), t('movers.preview.coin.unknownBody')]
        : [t('movers.preview.wait'), t('movers.preview.coin.asking')]
      : first
        ? [
            titleOf(first),
            // Two prices for one coin need the whole line.
            second && first.kind !== 'disagree'
              ? t('movers.preview.coin.andOneVenue')
              : detailOf(first),
          ]
        : verdict.like === 'sector' && sector
          ? [
              t('movers.preview.coin.withSector'),
              t(`movers.preview.sector.${wayOf(sector.change)}`, {
                sector: sector.label,
                percent: sizeText(sector.change),
              }),
            ]
          : [
              t(
                verdict.like === 'market'
                  ? 'movers.preview.withMarket'
                  : 'movers.preview.coin.alone',
              ),
              marketSays,
            ]

  const rows: Array<Comparison> = [
    { label: coin.symbol, value: change },
    ...(sector
      ? [{ label: sector.label, value: sector.change }]
      : context.market === null
        ? []
        : [
            {
              label: t('movers.preview.coin.cryptoMarket'),
              value: context.market,
            },
          ]),
    ...(context.bitcoin === null || coin.symbol === 'BTC'
      ? []
      : [{ label: 'Bitcoin', value: context.bitcoin }]),
  ]
  const place = { rank: coin.rank, sector: sector?.label }

  return (
    <>
      <Head
        aside={t('movers.preview.coin.marketCap', {
          value: formatCompactUsd(coin.marketCap),
        })}
        name={coin.name || coin.symbol}
        picture={
          <PairAvatar
            assetClass="crypto"
            base={coin.symbol}
            className="size-16 text-base"
            logoUrl={coin.logoUrl}
          />
        }
        sub={t(
          sector
            ? 'movers.preview.coin.placeInSector'
            : 'movers.preview.coin.place',
          place,
        )}
        value={formatPrice(coin.price)}
      />
      <PriceLine
        label={t('movers.preview.lastDay')}
        none={t('movers.preview.coin.noChart')}
        values={
          state === 'ready' ? values : state === 'loading' ? undefined : null
        }
      />
      <Moves
        moves={[
          { label: '1h', value: coin.percentChange1h },
          { label: '24h', value: change },
          { label: '7d', value: coin.percentChange7d },
        ]}
        note={state === 'ready' ? nameOf(opens.market) : undefined}
      />
      <Verdict detail={detail} title={title} tone={verdict.tone}>
        <CompareBars rows={rows} />
        <Facts
          facts={[
            coin.volume24h > 0 && {
              label: t('movers.preview.tradedDay'),
              look: little,
              value:
                times === null
                  ? formatCompactUsd(coin.volume24h)
                  : t('movers.preview.coin.forItsSize', {
                      times: timesText(times),
                      value: formatCompactUsd(coin.volume24h),
                    }),
            },
          ]}
        />
      </Verdict>
      {venues.length > 0 && (
        <Well
          note={t(
            between
              ? 'movers.preview.coin.priceAndDay'
              : 'movers.preview.coin.volumeAndDay',
          )}
          title={t('movers.preview.coin.where')}
        >
          <VenueRows
            absent={absent}
            between={between}
            chosen={chosen}
            venues={venuesToShow(venues, chosen, first)}
          />
        </Well>
      )}
      <Foot
        market={opens.market}
        watch={entryToInstrumentRef({
          symbol: opens.pair,
          assetClass: 'crypto',
        })}
      />
    </>
  )
}

const timesText = (times: number): string =>
  times >= 10 ? String(Math.round(times)) : times.toFixed(1)

/** What the coin can be held against, all from the list it stands on. */
function useContextOf(coin: TopCoin): {
  context: { market: number | null; bitcoin: number | null }
  sector: { label: string; change: number } | null
  /** Volume for its size, against a typical coin. */
  times: number | null
} {
  const { t } = useTranslation()
  const coins = useTopCoinsSnapshot()
  const { categoriesOf, membersOf } = useSectorMembership()
  const all = useMemo(() => {
    const list = [...coins.values()]
    return {
      bitcoin: coins.get('BTC')?.percentChange24h ?? null,
      market: summarizeMarket(list).capChange24hPct,
      median: medianTurnover(list),
      sectors: summarizeSectors(membersOf, coins, '24h'),
    }
  }, [coins, membersOf])
  const category = categoriesOf.get(coin.symbol.toUpperCase())?.[0]
  const sector = all.sectors.find((found) => found.category === category)
  const own = turnover(coin)
  return {
    context: all,
    sector: sector
      ? {
          label: t(`markets.category.${sector.category}`),
          change: sector.changePct,
        }
      : null,
    times: own !== null && all.median !== null ? own / all.median : null,
  }
}
