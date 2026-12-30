// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the pages in the panels of the top bar show of themselves. All of it is
// real: pieces of captures of the terminal, logos of plugins it has, an answer
// the command line gave and the first order book of /connectors. The styles are
// in styles/site.css.
import { code } from '@pairlens/design-system/classes'
import type { CSSProperties, ReactNode } from 'react'
import { READS } from '@/components/headless/content'
import { tinted } from '@/components/headless/Answered'
import { STILL } from '@/components/connectors/still'

/** They are fetched when a pointer or the keyboard gets to the bar: see `links`
 * in the design system's behaviors.ts. */
function Capture({
  of,
  width,
  height,
}: Record<'of', string> & Record<'width' | 'height', number>) {
  return (
    <img
      src={`/screens/menu-${of}.webp`}
      alt=""
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
    />
  )
}

/** One of each kind: exchanges, a chain, stocks, predictions, NFTs, AIs. */
const PLUGINS = [
  'binance',
  'okx',
  'coinbase',
  'openai',
  'alpaca',
  'polymarket',
  'jupiter',
  'anthropic',
  'opensea',
  'kraken',
  'ethereum',
  'bybit',
]

const TICKER = READS[0]

/** Five offers over five bids, the best ones in the middle. Its bars are as long
 * as what waits up to there. */
const BOOK = [STILL.asks, STILL.bids].map((side) => {
  let waits = 0
  const total = side.slice(0, 5).reduce((sum, [, size]) => sum + size, 0)
  return side.slice(0, 5).map(([price, size]) => {
    waits += size
    return { price: price.toLocaleString('en'), share: waits / total }
  })
})

export const HEADER_PICTURES: Partial<Record<string, ReactNode>> = {
  '/ai': <Capture of="ai" width={804} height={500} />,
  '/browser': <Capture of="browser" width={860} height={640} />,
  '/plugins': (
    <span className="menu-plugins">
      {PLUGINS.map((name) => (
        <img
          key={name}
          src={`/logos/${name}.webp`}
          alt=""
          width={56}
          height={56}
          loading="lazy"
          decoding="async"
        />
      ))}
    </span>
  ),
  '/mcp': <Capture of="mcp" width={960} height={560} />,
  '/headless': (
    <span className="menu-shell">
      <span className={code.quiet}>$ </span>
      <span className={code.key}>{TICKER.command}</span>
      {'\n'}
      {tinted(TICKER.answer)}
    </span>
  ),
  '/connectors': (
    <span className="dark menu-book">
      {BOOK.map((side, isBid) =>
        (isBid ? side : side.toReversed()).map(({ price, share }) => (
          <span
            key={price}
            style={{ '--share': share.toFixed(2) } as CSSProperties}
          >
            {price}
          </span>
        )),
      )}
    </span>
  ),
  '/charts': <Capture of="charts" width={664} height={680} />,
}
