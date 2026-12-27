// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef } from 'react'

import type { PanelPair } from './use-subject'
import type { Subject } from '@/lib/web-panel/subject'
import { formatMove } from '@/lib/format-move'
import { formatPrice, formatTokenPrice } from '@/lib/format-price'
import { subjectLabel } from '@/lib/web-panel/subject'
import { useTickerStream } from '@/hooks/use-ticker-stream'
import { webPages } from '@/lib/web-panel/pages'

/**
 * The title bar of a page's own window says what it is about and what that
 * costs now, because the board may be under another window. Once its panel is
 * off screen nobody keeps the price up to date, and it only says the name.
 */
export function useWindowTitle(
  paneId: string,
  windowed: boolean,
  subject: Subject | null,
  pair: PanelPair | null,
) {
  const priced =
    windowed && subject && subject.cls !== 'prediction' && subject.cls !== 'nft'
  const { ticker } = useTickerStream({
    market: pair?.market ?? '',
    pairKey: pair?.pairKey ?? '',
    enabled: Boolean(priced),
  })
  const name = subject ? subjectLabel(subject) : 'Pairlens'
  const last = priced ? ticker?.last : undefined
  const change = ticker?.change24h
  const price =
    last === undefined
      ? null
      : subject?.address
        ? formatTokenPrice(last)
        : formatPrice(last)
  const title = [
    name,
    price,
    price && typeof change === 'number' ? formatMove(change) : null,
  ]
    .filter(Boolean)
    .join('  ')

  const latest = useRef(title)
  latest.current = title
  useEffect(() => {
    if (!windowed) return
    webPages.windowTitle(paneId, latest.current)
    let said = latest.current
    const timer = setInterval(() => {
      if (said === latest.current) return
      said = latest.current
      webPages.windowTitle(paneId, said)
    }, 1000)
    return () => {
      clearInterval(timer)
      webPages.windowTitle(paneId, name)
    }
  }, [windowed, paneId, name])

  return title
}
