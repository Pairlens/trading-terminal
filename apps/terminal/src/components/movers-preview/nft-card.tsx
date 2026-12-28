// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A floor that moved: how many sales are behind it, and who holds the rest. */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import type { NftCollectionSummary } from '@pairlens/shared/nft-types'

import {
  Facts,
  Foot,
  Head,
  Moves,
  PriceLine,
  Verdict,
  Well,
} from '@/components/movers-preview/kit'
import { NftThumbnail } from '@/components/nft/nft-pane-primitives'
import { useRested } from '@/hooks/use-mover-preview'
import { useNftFloor } from '@/hooks/use-nft-floor'
import {
  useNftCollection,
  useNftOffers,
  useNftProviders,
} from '@/hooks/use-nft-market'
import { judgeFloor, pricePoints } from '@/lib/movers-preview/floor'
import {
  formatNftCount,
  formatNftPrice,
  formatNftUsdFull,
  nftRowKey,
} from '@/lib/nft/format'

const MONTH = 30

export function NftCard({ row: ranked }: { row: NftCollectionSummary }) {
  const { t } = useTranslation()
  const rested = useRested(nftRowKey(ranked))
  const row = useWhole(ranked, rested)
  const { basis, days, isLoading } = useNftFloor(row, rested)
  // One is enough: they come best first.
  const { offers } = useNftOffers(
    row.chain,
    row.contract,
    1,
    rested && row.topOffer === undefined,
  )
  const venue = useWhereItOpens()
  const { floorPrice: floor, priceCurrency: currency, sales24h: sales } = row

  const line = useMemo(
    () =>
      basis === 'floor'
        ? days.slice(-MONTH).map(({ price }) => price)
        : isLoading
          ? undefined
          : null,
    [basis, days, isLoading],
  )
  const since = (ago: number): number | null => {
    const then = basis === 'floor' && days.at(-1 - ago)?.price
    return then && floor ? (floor / then - 1) * 100 : null
  }

  const same = (offer: { priceCurrency: string; price: number } | undefined) =>
    // WETH is what bids are made in, and it is worth an ETH.
    offer &&
    offer.priceCurrency.replace(/^W/, '') === currency.replace(/^W/, '')
      ? offer.price
      : undefined
  const offer =
    row.topOffer ?? same(offers.find((one) => !one.tokenId && !one.trait))
  const sold = sales && row.volume24h ? row.volume24h / sales : undefined
  const points = pricePoints([
    ['offer', offer],
    ['floor', floor],
    ['sold', sold],
  ])
  const tone = judgeFloor(sales, row.floorChange24h ?? null)

  return (
    <>
      <Head
        aside={
          row.floorPriceUsd !== undefined &&
          t('movers.preview.nft.cheapest', {
            value: formatNftUsdFull(row.floorPriceUsd),
          })
        }
        name={row.name}
        picture={
          <NftThumbnail
            className="size-[92px] rounded-[16px]"
            imageUrl={row.imageUrl}
          />
        }
        sub={
          row.totalSupply
            ? t('movers.preview.nft.pieces', {
                count: row.totalSupply,
                number: formatNftCount(row.totalSupply),
              })
            : undefined
        }
        value={
          <>
            {formatNftPrice(floor)}
            <small className="ml-[5px] text-[0.56em] tracking-[-0.03em]">
              {currency}
            </small>
          </>
        }
      />
      <PriceLine
        label={t('movers.preview.nft.month')}
        none={t('movers.preview.nft.noHistory')}
        room={0.1}
        step
        values={line}
      />
      <Moves
        moves={[
          {
            label: '24h',
            value:
              row.floorChange24h === undefined
                ? null
                : row.floorChange24h * 100,
          },
          { label: '7d', value: since(7) },
          { label: '30d', value: since(MONTH) },
        ]}
        note={line ? t('movers.preview.nft.month') : undefined}
      />
      <Verdict
        detail={usualSales()}
        title={
          sales === undefined
            ? t('movers.preview.nft.noSales')
            : t(
                tone === 'one'
                  ? 'movers.preview.nft.onlySales'
                  : 'movers.preview.nft.sales',
                { count: sales, number: formatNftCount(sales) },
              )
        }
        tone={tone}
      >
        {points.length > 1 && (
          <div>
            <div
              aria-hidden
              className="relative mx-[7px] mt-1.5 mb-[13px] h-1 rounded-[2px] bg-key"
            >
              {points.map(({ id, left }) => (
                <i
                  className={cn(
                    'peek-slide absolute top-1/2 -translate-1/2 rounded-full ring-2 ring-well',
                    id === 'floor'
                      ? 'z-1 size-4 bg-asset-nft'
                      : 'size-2.5 bg-quiet',
                  )}
                  key={id}
                  style={{ left: `${left}%` }}
                />
              ))}
            </div>
            <ul className="flex justify-between gap-2 text-[0.92em] leading-[1.2] [&>:last-child]:text-right [&>:nth-child(2):not(:last-child)]:text-center">
              {points.map(({ id, price }) => (
                <li
                  className={id === 'floor' ? 'font-semibold' : 'text-quiet'}
                  key={id}
                >
                  <b className="mb-[3px] block font-display text-[1.22em] leading-none font-semibold tracking-[-0.025em] text-foreground">
                    {formatNftPrice(price)}
                  </b>
                  {t(`movers.preview.nft.price.${id}`)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <Facts
          facts={[
            row.volume24h !== undefined && {
              label: t('movers.preview.tradedDay'),
              value: formatNftPrice(row.volume24h, currency),
            },
            offer !== undefined &&
              floor !== undefined &&
              offer < floor && {
                label: t('movers.preview.nft.sureSale'),
                value: t('movers.preview.nft.belowFloor', {
                  percent: `${Math.round((1 - offer / floor) * 100)}%`,
                }),
              },
          ]}
        />
      </Verdict>
      {row.ownerCount && row.totalSupply ? (
        <Well title={t('movers.preview.nft.holders')}>
          <div>
            <div aria-hidden className="h-2 rounded-[4px] bg-key">
              <i
                className="peek-slide block h-full rounded-[4px] bg-asset-nft"
                style={{
                  width: `${Math.min(100, (row.ownerCount / row.totalSupply) * 100)}%`,
                }}
              />
            </div>
            <p className="mt-2 text-quiet">
              {t('movers.preview.nft.wallets', {
                count: row.ownerCount,
                each: (row.totalSupply / row.ownerCount).toFixed(1),
                number: formatNftCount(row.ownerCount),
              })}
            </p>
          </div>
        </Well>
      ) : null}
      <Foot {...venue} />
    </>
  )

  /** Many or few only means something against a usual day. */
  function usualSales(): string {
    if (row.salesChange24h !== undefined) {
      const percent = `${Math.abs(Math.round(row.salesChange24h * 100))}%`
      return t(
        percent === '0%'
          ? 'movers.preview.nft.asBefore'
          : row.salesChange24h > 0
            ? 'movers.preview.nft.moreThanBefore'
            : 'movers.preview.nft.fewerThanBefore',
        { percent },
      )
    }
    if (row.sales7d !== undefined) {
      const usual = Math.max(1, Math.round(row.sales7d / 7))
      return t('movers.preview.nft.usual', {
        count: usual,
        number: formatNftCount(usual),
      })
    }
    return t('movers.preview.nft.lastDay')
  }
}

/** A ranking leaves out who holds it, which the page of a collection knows. */
function useWhole(
  row: NftCollectionSummary,
  rested: boolean,
): NftCollectionSummary {
  const { collection } = useNftCollection(
    row.chain,
    row.contract,
    rested && (row.ownerCount === undefined || row.totalSupply === undefined),
  )
  return {
    ...row,
    floorPriceUsd: row.floorPriceUsd ?? collection?.floorPriceUsd,
    ownerCount: row.ownerCount ?? collection?.ownerCount,
    topOffer: row.topOffer ?? collection?.topOffer,
    totalSupply: row.totalSupply ?? collection?.totalSupply,
  }
}

/** The marketplace that takes orders here, or whoever answers when none does. */
function useWhereItOpens(): { icon?: string; market: string; name: string } {
  const providers = useNftProviders()
  const provider =
    providers.find(({ manifest }) =>
      manifest.capabilities.some(({ id }) => id === 'trading:orders'),
    ) ?? providers[0]
  return {
    icon: provider?.manifest.icon,
    market: provider?.manifest.id ?? '',
    name: provider?.manifest.name ?? '',
  }
}
