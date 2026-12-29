// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The seven columns under "What can I trade?", in the order the terminal shows
// its asset classes.
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { SNAPSHOT_DATE } from '@/lib/market'

/** A logo from `public/logos` with the name it goes by. */
export type Mark = readonly [logo: string, name: string]

export type Group =
  /** Names as large as headings, each with its logo in front. */
  | { kind: 'names'; size: number; heading?: string; marks: Array<Mark> }
  /** One line: "Through Alpaca". */
  | { kind: 'through'; marks: Array<Mark> }
  /** Logos as pictures, with the name under them. */
  | {
      kind: 'pictures'
      perRow: number
      width: number
      heading?: string
      marks: Array<Mark>
    }
  | { kind: 'questions'; heading: string; questions: Array<string> }

export interface AssetClass {
  asset: InstrumentClass
  name: string
  text: string
  groups: Array<Group>
}

export const ASSET_CLASSES: ReadonlyArray<AssetClass> = [
  {
    asset: 'spot',
    name: 'Spot',
    text: 'Buy and sell crypto directly on 14 exchanges.',
    groups: [
      {
        kind: 'names',
        size: 36,
        marks: [
          ['binance', 'Binance'],
          ['okx', 'OKX'],
          ['coinbase', 'Coinbase'],
          ['bybit', 'Bybit'],
          ['kraken', 'Kraken'],
          ['kucoin', 'KuCoin'],
          ['gate', 'Gate'],
          ['bitget', 'Bitget'],
          ['cryptocom', 'Crypto.com'],
          ['mexc', 'MEXC'],
          ['htx', 'HTX'],
          ['bitvavo', 'Bitvavo'],
          ['bitfinex', 'Bitfinex'],
          ['upbit', 'Upbit'],
        ],
      },
    ],
  },
  {
    asset: 'stocks',
    name: 'Stocks',
    text: 'Trade US stocks and ETFs. See when the market opens and closes.',
    groups: [
      {
        kind: 'pictures',
        perRow: 5,
        width: 94,
        marks: [
          ['stock-aapl', 'Apple'],
          ['stock-tsla', 'Tesla'],
          ['stock-nvda', 'Nvidia'],
          ['stock-amzn', 'Amazon'],
          ['stock-msft', 'Microsoft'],
          ['stock-googl', 'Google'],
          ['stock-meta', 'Meta'],
          ['stock-nflx', 'Netflix'],
          ['stock-dis', 'Disney'],
          ['stock-nke', 'Nike'],
          ['stock-sbux', 'Starbucks'],
          ['stock-spot', 'Spotify'],
          ['stock-uber', 'Uber'],
          ['stock-amd', 'AMD'],
          ['stock-coin', 'Coinbase'],
        ],
      },
      { kind: 'through', marks: [['alpaca', 'Alpaca']] },
    ],
  },
  {
    asset: 'perp',
    name: 'Perps',
    text: 'Compare funding rates for perpetual futures across six exchanges.',
    groups: [
      {
        kind: 'names',
        size: 34,
        marks: [
          ['binance', 'Binance'],
          ['bybit', 'Bybit'],
          ['okx', 'OKX'],
          ['kucoin', 'KuCoin'],
          ['kraken', 'Kraken'],
          ['hyperliquid', 'Hyperliquid'],
        ],
      },
      {
        kind: 'pictures',
        heading: 'With contracts on',
        perRow: 5,
        width: 96,
        marks: [
          ['coin-btc', 'Bitcoin'],
          ['coin-eth', 'Ethereum'],
          ['coin-sol', 'Solana'],
          ['coin-xrp', 'XRP'],
          ['coin-doge', 'Dogecoin'],
          ['coin-bnb', 'BNB'],
          ['coin-ada', 'Cardano'],
          ['coin-avax', 'Avalanche'],
          ['coin-link', 'Chainlink'],
          ['coin-ltc', 'Litecoin'],
        ],
      },
    ],
  },
  {
    asset: 'dex',
    name: 'On-chain',
    text: 'Swap tokens on six networks with your own wallet.',
    groups: [
      {
        kind: 'names',
        size: 42,
        marks: [
          ['solana', 'Solana'],
          ['ethereum', 'Ethereum'],
          ['base', 'Base'],
          ['arbitrum', 'Arbitrum'],
          ['bsc', 'BNB Chain'],
          ['polygon', 'Polygon'],
        ],
      },
      {
        kind: 'names',
        heading: 'With routes and pools from',
        size: 26,
        marks: [
          ['jupiter', 'Jupiter'],
          ['coin-uni', 'Uniswap'],
          ['coin-cake', 'PancakeSwap'],
          ['coin-ray', 'Raydium'],
          ['coin-orca', 'Orca'],
          ['coin-knc', 'KyberSwap'],
        ],
      },
    ],
  },
  {
    asset: 'prediction',
    name: 'Predictions',
    text: 'See how traders price the chances of an event and trade on the outcome.',
    groups: [
      {
        kind: 'names',
        size: 42,
        marks: [
          ['polymarket', 'Polymarket'],
          ['kalshi', 'Kalshi'],
        ],
      },
      {
        kind: 'questions',
        heading: `Polymarket examples from ${SNAPSHOT_DATE}`,
        questions: [
          'Fed Decision in January?',
          'NBA: 2027 Champion',
          'Which company has best AI model end of 2026?',
          'What price will Bitcoin hit in 2026?',
          'Who will die in Avengers: Doomsday?',
          'Presidential Election Winner 2028',
        ],
      },
    ],
  },
  {
    asset: 'memecoin',
    name: 'Memecoins',
    text: 'Follow new tokens from launch to exchange listings.',
    groups: [
      {
        kind: 'pictures',
        perRow: 5,
        width: 96,
        marks: [
          ['coin-doge', 'Dogecoin'],
          ['coin-shib', 'Shiba Inu'],
          ['coin-pepe', 'Pepe'],
          ['coin-bonk', 'Bonk'],
          ['coin-wif', 'dogwifhat'],
          ['coin-pengu', 'Pudgy Penguins'],
          ['coin-floki', 'Floki'],
          ['coin-popcat', 'Popcat'],
          ['coin-brett', 'Brett'],
          ['coin-mog', 'Mog Coin'],
        ],
      },
      {
        kind: 'names',
        heading: 'And new ones as they launch on',
        size: 26,
        marks: [
          ['pump', 'pump.fun'],
          ['meteora', 'Meteora'],
          ['coin-ray', 'Raydium'],
        ],
      },
    ],
  },
  {
    asset: 'nft',
    name: 'NFTs',
    text: 'Compare offers and listings for a collection side by side.',
    groups: [
      {
        kind: 'pictures',
        perRow: 4,
        width: 126,
        marks: [
          ['nft-bored-ape-yacht-club', 'Bored Ape Yacht Club'],
          ['nft-pudgy-penguins', 'Pudgy Penguins'],
          ['nft-azuki', 'Azuki'],
          ['nft-milady-maker', 'Milady Maker'],
          ['nft-doodles', 'Doodles'],
          ['nft-moonbirds', 'Moonbirds'],
          ['nft-mutant-ape-yacht-club', 'Mutant Ape Yacht Club'],
          ['nft-chromie-squiggle', 'Chromie Squiggle'],
        ],
      },
      { kind: 'through', marks: [['opensea', 'OpenSea']] },
    ],
  },
]
