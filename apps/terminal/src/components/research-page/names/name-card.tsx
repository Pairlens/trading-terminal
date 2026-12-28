// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The closer look at something a report names: the card that Movers has for
 * its kind, fed for one that is on no list.
 */
import { useMemo } from 'react'

import type { AskInstrument } from '@/lib/research/ask'
import type { MoverRow } from '@/lib/spot-movers'
import { CoinCard } from '@/components/movers-preview/coin-card'
import { PerpCard } from '@/components/movers-preview/perp-card'
import { StockCard } from '@/components/movers-preview/stock-card'
import { CompanyCard } from '@/components/research-page/names/company-card'
import { PlainCard } from '@/components/research-page/names/plain-card'
import { useBulkTickers } from '@/hooks/use-bulk-ticker-quotes'
import { usePerpQuotes } from '@/hooks/use-funding-rates'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { useRested, useStockHistory } from '@/hooks/use-mover-preview'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { venuesAt, venuesOf } from '@/lib/movers-preview/coin'
import { lastSession, stockDays } from '@/lib/movers-preview/stock'
import { baseOf } from '@/lib/research/subject'

export function NameCard({ one }: { one: AskInstrument }) {
  switch (one.ref.cls) {
    case 'stocks':
      return <Stock one={one} />
    case 'spot':
      return <Coin one={one} />
    case 'perp':
      return <Perp one={one} />
    default:
      return <PlainCard one={one} />
  }
}

type Props = { one: AskInstrument }

/** With the broker's price when there is a broker, and one that answers. */
function Stock({ one: { name, ref } }: Props) {
  const { id: symbol, market } = ref
  const { state } = useMarketCredentialGate(market)
  const { snapshots } = useBulkTickers()
  const entries = snapshots.find((one) => one.market === market)?.tickers
  const quoted = useQuoted(market, symbol, state === 'ok')
  const row = useMemo((): MoverRow | null => {
    const entry = entries?.find((one) => one.symbol === symbol)
    const known = entry
      ? {
          price: entry.price,
          changePct: entry.change24h,
          volume24h: entry.volume24h ?? null,
        }
      : quoted
    return (
      known && { ...known, symbol, name, logoUrl: null, turnoverMultiple: null }
    )
  }, [entries, name, quoted, symbol])
  return row ? (
    <StockCard entries={entries ?? NOBODY} market={market} row={row} who />
  ) : (
    <CompanyCard
      connected={state === 'ok'}
      market={market}
      name={name}
      symbol={symbol}
    />
  )
}

const NOBODY: [] = []

/** Its price from its own candles: the broker's list holds the large ones. */
function useQuoted(
  market: string,
  symbol: string,
  connected: boolean,
): Pick<MoverRow, 'price' | 'changePct' | 'volume24h'> | null {
  const { days, session } = useStockHistory(
    market,
    symbol,
    useRested(symbol) && connected,
  )
  return useMemo(() => {
    const line = session && lastSession(session)
    const price = line?.at(-1) ?? days?.at(-1)?.close
    if (!price || !days) return null
    const before = stockDays(days, price)?.before
    return before
      ? { price, changePct: (price / before - 1) * 100, volume24h: null }
      : null
  }, [days, session])
}

/** The list of the large coins knows more than any one exchange. */
function Coin({ one }: Props) {
  const { id: pair, market } = one.ref
  const base = baseOf(one.ref)
  const coin = useTopCoinsSnapshot().get(base)
  const { snapshots } = useBulkTickers()
  const venues = useMemo(
    () =>
      coin
        ? venuesAt(venuesOf(snapshots, new Set([base])), base, coin.price)
        : [],
    [base, coin, snapshots],
  )
  return coin ? (
    <CoinCard
      chosen={market}
      coin={coin}
      opens={{ market, pair }}
      venues={venues}
    />
  ) : (
    <PlainCard one={one} />
  )
}

function Perp({ one }: Props) {
  const { entries, venue } = usePerpQuotes()
  const { id, market } = one.ref
  const entry = entries.find(({ symbol }) => symbol === id)
  return entry && venue?.market === market ? (
    <PerpCard base={baseOf(one.ref)} entry={entry} venue={venue} />
  ) : (
    <PlainCard one={one} />
  )
}
