// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the pages in the panels of the top bar show of themselves. All of it is
// real: pieces of captures of the terminal, logos of plugins it has, and an
// answer the command line gave. The styles are in styles/site.css.
import { code } from '@pairlens/design-system/classes'
import type { ReactNode } from 'react'
import { READS } from '@/components/headless/content'
import { tinted } from '@/components/headless/Answered'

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
  '/charts': <Capture of="charts" width={664} height={680} />,
}
