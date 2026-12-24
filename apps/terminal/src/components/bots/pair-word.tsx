// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pair in the "New bot" sentence. Anything the venue lists can be found,
 * the ones you watch come first, and a pair typed in full is taken as typed:
 * a venue's list is not always complete, and the venue is the judge of that.
 */
import { useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { FinderGroup, FinderRow } from '@/components/chrome/ask-finder'
import { AskFinder } from '@/components/chrome/ask-finder'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { normalizePairKey } from '@/lib/pairs'
import {
  readWatchlistEntry,
  useWatchlistsStore,
} from '@/stores/watchlists-store'

/** Venues whose connector ships no list still have the obvious ones. */
const FLOOR = ['BTC-USDT', 'ETH-USDT', 'SOL-USDT', 'XRP-USDT', 'BNB-USDT']

const WHOLE_PAIR = /^[^\s-]+[-/_][^\s-]+$/

export function PairWord({
  market,
  venue,
  pair,
  onChange,
}: {
  market: string
  venue: string
  pair: string
  onChange: (pair: string) => void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const lists = useWatchlistsStore((s) => s.state.lists)
  const watched = useMemo(() => {
    const pairs = new Set<string>()
    for (const list of lists) {
      for (const entry of list.symbols) {
        const ref = readWatchlistEntry(entry)
        if (ref.cls === 'spot') pairs.add(ref.id)
      }
    }
    return [...pairs].slice(0, 40)
  }, [lists])

  // One letter matches half a venue; the list already here does better.
  const asked = useDeferredValue(query)
  const top = useMarketInstruments({ market })
  const found = useMarketInstruments({
    market,
    q: asked.length >= 2 ? asked : undefined,
  })
  const yours = useMarketInstruments({
    market,
    symbols: watched.join(',') || undefined,
  })

  const groups = useMemo((): Array<FinderGroup<string>> => {
    const taken = new Set<string>()
    const rows = (
      items: ReadonlyArray<{ symbol: string; base: string; name: string }>,
    ): Array<FinderRow<string>> =>
      items.flatMap((item) => {
        if (taken.has(item.symbol)) return []
        taken.add(item.symbol)
        return [
          {
            value: item.symbol,
            label: item.symbol,
            hint: item.name === item.base ? undefined : item.name,
            icon: <PairAvatar base={item.base} size="md" />,
          },
        ]
      })
    const mine = rows(
      watched.length > 0
        ? yours.items.filter((item) => watched.includes(item.symbol))
        : [],
    )
    const listed = rows([
      ...(asked.length >= 2 ? found.items : []),
      ...top.items,
    ])
    const floor =
      mine.length + listed.length === 0
        ? rows(
            FLOOR.map((symbol) => ({
              symbol,
              base: symbol.split('-')[0],
              name: symbol.split('-')[0],
            })),
          )
        : []
    const typed = WHOLE_PAIR.test(asked) ? normalizePairKey(asked) : null
    return [
      { label: t('botsPage.write.watched'), rows: mine },
      {
        label: t('botsPage.write.onVenue', { venue }),
        rows: [...listed, ...floor],
      },
      ...(typed && !taken.has(typed)
        ? [
            {
              label: t('botsPage.write.asTyped'),
              rows: rows([
                {
                  symbol: typed,
                  base: typed.split('-')[0],
                  name: typed.split('-')[0],
                },
              ]),
            },
          ]
        : []),
    ]
  }, [asked, found.items, t, top.items, venue, watched, yours.items])

  return (
    <AskFinder
      label={t('botsPage.write.pair')}
      word={pair}
      value={pair}
      inline
      groups={groups}
      placeholder={t('botsPage.write.searchPairs', { venue })}
      none={t('botsPage.write.noPair', { venue })}
      onQuery={setQuery}
      onChange={onChange}
    />
  )
}
