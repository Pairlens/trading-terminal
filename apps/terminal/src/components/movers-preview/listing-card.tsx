// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Something that started trading. It is too young to compare with anything, so
 * the card says what it is, whether anybody trades it and how to get out.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { stockName } from '@pairlens/plugins/catalog'
import { USD_PEGGED } from '@pairlens/shared/usd-pegged'
import type {
  PoolListingEntry,
  TopCoin,
} from '@pairlens/shared/instrument-types'

import type { NewListingRow } from '@/lib/new-listings'
import {
  Facts,
  Foot,
  Head,
  Moves,
  PriceLine,
  Verdict,
  Well,
  shareText,
  useVenueName,
} from '@/components/movers-preview/kit'
import { VenueRows, useAbsence } from '@/components/movers-preview/venue-rows'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useBulkTickers } from '@/hooks/use-bulk-ticker-quotes'
import { HOUR_MS, useRested, useWeekOfHours } from '@/hooks/use-mover-preview'
import { dexChain } from '@/lib/dex/chain-catalog'
import { titleCaseVenue } from '@/lib/dex/pool-math'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'
import { formatRelativeTime } from '@/lib/format-time'
import { entryToInstrumentRef } from '@/lib/market-ref/entry'
import { venuesOf, venuesToShow } from '@/lib/movers-preview/coin'
import {
  APART,
  TRY_OUT_USD,
  againstShare,
  costToLeave,
  readListing,
  readPool,
} from '@/lib/movers-preview/listing'
import { changeSince } from '@/lib/movers-preview/perp'
import { shortCompanyName } from '@/lib/movers-preview/stock'
import { stockBehind } from '@/lib/research/kinds'

type ListingProps = {
  /** The exchange in use. */
  chosen: string
  /** The coin, where it was one before it got here. */
  coin: TopCoin | undefined
  row: NewListingRow
}

export function ListingCard(props: ListingProps) {
  return props.row.pool ? (
    <PoolCard pool={props.row.pool} row={props.row} />
  ) : (
    <VenueListing {...props} />
  )
}

function VenueListing({ chosen, coin, row }: ListingProps) {
  const { t } = useTranslation()
  const nameOf = useVenueName()
  const base = row.base ?? row.label
  const { settled, snapshots } = useBulkTickers()
  const candles = useWeekOfHours(row.market, row.label, useRested(row.key))

  const venues = useMemo(
    () => venuesOf(snapshots, new Set([base])).get(base) ?? [],
    [base, snapshots],
  )
  const here = snapshots
    .find(({ market }) => market === row.market)
    ?.tickers.find(({ symbol }) => symbol === row.label)
  const inDollars = USD_PEGGED.has(row.quote ?? '')
  const volume = (inDollars && here?.volume24h) || null
  const price = inDollars ? (here?.price ?? row.priceUsd) : row.priceUsd
  const others = venues.filter(({ market }) => market !== row.market).length
  const reading = readListing(volume, others)
  const absent = useAbsence(
    chosen,
    venues,
    snapshots.some(({ market }) => market === chosen),
  )

  const ticker = stockBehind(base, 'spot')
  const company = ticker && (stockName(ticker) ?? ticker)
  const share = ticker
    ? snapshots
        .flatMap(({ tickers }) => tickers)
        .find(({ symbol }) => symbol === ticker)?.price
    : undefined
  const apart = share && price ? againstShare(price, share) : null

  const last = candles?.at(-1)?.close
  const since = (hours: number) =>
    candles && last
      ? changeSince(candles, HOUR_MS, Date.now() - hours * HOUR_MS, last)
      : null
  const start = candles?.[0].open
  const venue = nameOf(row.market)

  const [title, detail] =
    reading.kind === 'unknown'
      ? settled
        ? [
            t('movers.preview.unknown'),
            t('movers.preview.listing.noVolume', { venue }),
          ]
        : [t('movers.preview.wait'), t('movers.preview.coin.asking')]
      : [
          t(`movers.preview.listing.${reading.kind}`),
          reading.kind === 'nobody'
            ? t('movers.preview.listing.nobodyBody', {
                value: formatCompactUsd(volume!),
              })
            : reading.kind === 'onlyHere'
              ? t('movers.preview.listing.onlyHereBody', { venue })
              : t('movers.preview.listing.elsewhereBody', { count: others }),
        ]

  return (
    <>
      <Head
        aside={
          volume !== null &&
          t('movers.preview.listing.traded', {
            value: formatCompactUsd(volume),
          })
        }
        name={coin?.name ?? row.label}
        picture={
          <PairAvatar
            assetClass="crypto"
            base={base}
            className="size-16 text-base"
            logoUrl={coin?.logoUrl ?? null}
          />
        }
        sub={
          company
            ? t('movers.preview.listing.share', {
                company: shortCompanyName(company),
              })
            : coin && row.label
        }
        value={price === null ? '--' : formatPrice(price)}
      />
      <PriceLine
        label={t('movers.preview.listing.sinceStart')}
        none={t('movers.preview.noChart')}
        step
        // From the price it opened at, or its first hour is not on it.
        values={candles && [start!, ...candles.map(({ close }) => close)]}
      />
      <Moves
        moves={[
          { label: '1h', value: since(1) },
          { label: '24h', value: here?.change24h ?? since(24) },
          {
            label: t('movers.preview.listing.start'),
            value: start && last ? (last / start - 1) * 100 : null,
          },
        ]}
        note={candles ? venue : undefined}
      />
      <Verdict detail={detail} title={title} tone={reading.tone}>
        {share !== undefined && apart !== null && (
          <Facts
            facts={[
              {
                label: t('movers.preview.listing.itself', {
                  company: shortCompanyName(company!),
                }),
                value: formatPrice(share),
              },
              {
                label: t('movers.preview.listing.here'),
                look: Math.abs(apart) >= APART,
                value:
                  Math.abs(apart) < APART
                    ? t('movers.preview.listing.same')
                    : t(
                        apart > 0
                          ? 'movers.preview.listing.dearer'
                          : 'movers.preview.listing.cheaper',
                        { percent: shareText(Math.abs(apart)) },
                      ),
              },
            ]}
          />
        )}
      </Verdict>
      <Well
        note={
          venues.length > 0 ? t('movers.preview.coin.volumeAndDay') : undefined
        }
        title={t('movers.preview.listing.listed', {
          when: formatRelativeTime(row.listedAt),
        })}
      >
        <VenueRows
          absent={absent}
          chosen={chosen}
          // Where a click goes comes first here, whatever is in use.
          venues={venuesToShow(venues, row.market).slice(0, absent ? 4 : 5)}
        />
      </Well>
      <Foot
        market={row.market}
        watch={entryToInstrumentRef({
          symbol: row.label,
          assetClass: 'crypto',
        })}
      />
    </>
  )
}

/** A pool: what its list says about it, so nothing is asked. */
function PoolCard({
  pool,
  row,
}: {
  pool: PoolListingEntry
  row: NewListingRow
}) {
  const { t } = useTranslation()
  const chain = dexChain(row.market)?.displayName ?? row.market
  const place = titleCaseVenue(pool.dexName)
  const reserve = row.liquidityUsd ?? 0
  const buys = pool.trades24h?.buys ?? null
  const sells = pool.trades24h?.sells ?? null
  const { kind, tone } = readPool({ buys, reserveUsd: reserve, sells })
  const cost = {
    amount: `$${TRY_OUT_USD.toLocaleString('en-US')}`,
    percent: shareText(costToLeave(reserve)),
  }

  return (
    <>
      <Head
        aside={
          pool.fdvUsd
            ? t('movers.preview.listing.fdv', {
                value: formatCompactUsd(pool.fdvUsd),
              })
            : undefined
        }
        name={row.label}
        picture={
          <PairAvatar
            assetClass="dex"
            base={row.base ?? row.label}
            className="size-16 text-base"
          />
        }
        sub={
          place ? t('movers.preview.listing.poolOn', { chain, place }) : chain
        }
        value={pool.priceUsd === null ? '--' : formatPrice(pool.priceUsd)}
      />
      <Moves
        moves={[{ label: '24h', value: pool.change24hPct }]}
        note={t('movers.preview.listing.listed', {
          when: formatRelativeTime(row.listedAt),
        })}
      />
      <Verdict
        detail={
          kind === 'noSales'
            ? t('movers.preview.listing.noSalesBody', { count: buys! })
            : t('movers.preview.listing.costToLeave', cost)
        }
        title={t(`movers.preview.listing.${kind}`)}
        tone={tone}
      >
        <Facts
          facts={[
            {
              label: t('movers.preview.listing.inThePool'),
              look: kind === 'hardToLeave',
              value: formatCompactUsd(reserve),
            },
            pool.volume24hUsd !== null && {
              label: t('movers.preview.tradedDay'),
              value: formatCompactUsd(pool.volume24hUsd),
            },
            buys !== null &&
              sells !== null && {
                label: t('movers.preview.listing.buysAndSells'),
                look: kind === 'noSales',
                value: `${buys.toLocaleString('en-US')} / ${sells.toLocaleString('en-US')}`,
              },
          ]}
        />
      </Verdict>
      <Foot market={row.market} />
    </>
  )
}
