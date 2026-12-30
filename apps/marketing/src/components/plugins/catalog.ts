// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Every plugin that ships with the terminal, the way /plugins shows it. This is
// a copy of the list in apps/terminal (`BOOTSTRAP_PLUGINS`), because this site
// cannot load forty connectors to print their names.
// `__tests__/catalog.test.ts` compares the two, so a plugin that is added,
// removed or renamed there fails the test here until this page says so too.

import { THEMES, themeMark } from './themes'
import type { Field } from '@pairlens/design-system/classes'

export interface Plugin {
  id: string
  name: string
  logo: string
  /** A few words for the reader who does not know the name. */
  note?: string
  /** Its service does not answer a web page, or it needs the keychain. */
  desktopOnly?: boolean
  /** Its prices answer a web page and its accounts do not. */
  tradesOnDesktop?: boolean
  /** The colour its page opens on, where that is not the one of its family. */
  on?: Field | `#${string}`
  /** What one of our own family plugins adds to the terminal. */
  panels?: number
  boards?: number
}

export interface Family {
  /** The family every manifest is stamped with. */
  id: string
  /** The colour of its card. */
  on: Field | 'cream'
  /** What one of them is, said in a search result. */
  kind: string
  /** Other words people type when they look for one. */
  words: string
  plugins: ReadonlyArray<Plugin>
}

export const FAMILIES = {
  exchanges: {
    id: 'cex-spot',
    on: 'gold',
    kind: 'Crypto exchange',
    words: 'spot cex bitcoin btc coins',
    plugins: [
      { id: 'okx-market-connector', name: 'OKX', logo: '/logos/okx.webp' },
      {
        id: 'binance-market-connector',
        name: 'Binance',
        logo: '/logos/binance.webp',
        tradesOnDesktop: true,
      },
      {
        id: 'coinbase-market-connector',
        name: 'Coinbase',
        logo: '/logos/coinbase.webp',
        tradesOnDesktop: true,
      },
      {
        id: 'kraken-market-connector',
        name: 'Kraken',
        logo: '/logos/kraken.webp',
        tradesOnDesktop: true,
      },
      {
        id: 'bybit-market-connector',
        name: 'Bybit',
        logo: '/logos/bybit.webp',
      },
      {
        id: 'kucoin-market-connector',
        name: 'KuCoin',
        logo: '/logos/kucoin.webp',
        desktopOnly: true,
      },
      {
        id: 'bitget-market-connector',
        name: 'Bitget',
        logo: '/logos/bitget.webp',
        tradesOnDesktop: true,
      },
      {
        id: 'gate-market-connector',
        name: 'Gate.io',
        logo: '/logos/gate.webp',
        tradesOnDesktop: true,
      },
      {
        id: 'cryptocom-market-connector',
        name: 'Crypto.com',
        logo: '/logos/cryptocom.webp',
      },
      {
        id: 'mexc-market-connector',
        name: 'MEXC',
        logo: '/logos/mexc.webp',
        desktopOnly: true,
      },
      { id: 'htx-market-connector', name: 'HTX', logo: '/logos/htx.webp' },
      {
        id: 'bitfinex-market-connector',
        name: 'Bitfinex',
        logo: '/logos/bitfinex.webp',
        desktopOnly: true,
      },
      {
        id: 'bitvavo-market-connector',
        name: 'Bitvavo',
        logo: '/logos/bitvavo.webp',
      },
      {
        id: 'upbit-market-connector',
        name: 'Upbit',
        logo: '/logos/upbit.webp',
      },
    ],
  },
  futures: {
    id: 'cex-futures',
    on: 'orange',
    kind: 'Crypto futures',
    words: 'perpetuals perps funding leverage bitcoin btc',
    plugins: [
      {
        id: 'binance-futures-market-connector',
        name: 'Binance Futures',
        logo: '/logos/binance.webp',
        tradesOnDesktop: true,
      },
      {
        id: 'bybit-futures-market-connector',
        name: 'Bybit Futures',
        logo: '/logos/bybit.webp',
      },
      {
        id: 'okx-futures-market-connector',
        name: 'OKX Futures',
        logo: '/logos/okx.webp',
      },
      {
        id: 'kucoin-futures-market-connector',
        name: 'KuCoin Futures',
        logo: '/logos/kucoin.webp',
        desktopOnly: true,
      },
      {
        id: 'kraken-futures-market-connector',
        name: 'Kraken Futures',
        logo: '/logos/kraken.webp',
        desktopOnly: true,
      },
      {
        id: 'hyperliquid-market-connector',
        name: 'Hyperliquid',
        logo: '/logos/hyperliquid.webp',
      },
      {
        id: 'coinglass-liquidations',
        name: 'Coinglass',
        logo: '/logos/coinglass.webp',
        note: 'Liquidations',
        desktopOnly: true,
      },
      {
        id: 'deribit-options-provider',
        name: 'Deribit Options',
        logo: '/logos/deribit.webp',
        note: 'Expected moves, no key',
      },
      {
        id: 'pairlens-cex-futures',
        name: 'Pairlens Futures',
        logo: '/logos/pairlens-futures.svg',
        panels: 10,
        boards: 5,
      },
    ],
  },
  onChain: {
    id: 'dex',
    on: 'cyan',
    kind: 'On-chain trading',
    words: 'dex swap defi wallet kyberswap bsc uniswap',
    plugins: [
      {
        id: 'jupiter-dex-connector',
        name: 'Jupiter',
        logo: '/logos/jupiter.webp',
        note: 'Solana swaps',
      },
      {
        id: 'ethereum-dex-connector',
        name: 'Ethereum',
        logo: '/logos/ethereum.webp',
        note: 'Swaps',
      },
      {
        id: 'base-dex-connector',
        name: 'Base',
        logo: '/logos/base.webp',
        note: 'Swaps',
      },
      {
        id: 'arbitrum-dex-connector',
        name: 'Arbitrum',
        logo: '/logos/arbitrum.webp',
        note: 'Swaps',
      },
      {
        id: 'bsc-dex-connector',
        name: 'BNB Chain',
        logo: '/logos/bsc.webp',
        note: 'Swaps',
      },
      {
        id: 'polygon-dex-connector',
        name: 'Polygon',
        logo: '/logos/polygon.webp',
        note: 'Swaps',
      },
      {
        id: 'lifi-bridge-connector',
        name: 'LI.FI',
        logo: '/logos/lifi.webp',
        note: 'Bridge',
      },
      {
        id: 'geckoterminal-data-provider',
        name: 'GeckoTerminal',
        logo: '/logos/geckoterminal.webp',
        note: 'Pool charts',
      },
      {
        id: 'dexscreener-data-provider',
        name: 'DexScreener',
        logo: '/logos/dexscreener.webp',
        note: 'Pool reserves',
      },
      {
        id: 'dexpaprika-data-provider',
        name: 'DexPaprika',
        logo: '/logos/dexpaprika.webp',
        note: 'Pool data',
        desktopOnly: true,
      },
      {
        id: 'helius-rpc-provider',
        name: 'Helius',
        logo: '/logos/helius.webp',
        note: 'Solana node',
      },
      {
        id: 'pairlens-dex',
        name: 'Pairlens DEX',
        logo: '/logos/pairlens-dex.svg',
        panels: 13,
        boards: 4,
      },
    ],
  },
  memecoins: {
    id: 'memes',
    on: 'magenta',
    kind: 'Memecoins',
    words: 'pump launchpad solana',
    plugins: [
      {
        id: 'memecoin-data-provider',
        name: 'Memecoin Feed',
        logo: '/logos/memecoin-feed.svg',
        note: 'New launches and the survivors',
      },
      {
        id: 'pairlens-memecoins',
        name: 'Pairlens Memecoins',
        logo: '/logos/pairlens-memecoins.svg',
        panels: 7,
        boards: 4,
      },
    ],
  },
  stocks: {
    id: 'equities',
    on: 'green',
    kind: 'US stocks',
    words: 'equities shares broker apple tesla',
    plugins: [
      {
        id: 'alpaca-market-connector',
        name: 'Alpaca',
        logo: '/logos/alpaca.webp',
        note: 'US stocks and ETFs, paper or live',
      },
      {
        id: 'pairlens-equities',
        name: 'Pairlens Equities',
        logo: '/logos/pairlens-equities.svg',
        panels: 8,
        boards: 4,
      },
    ],
  },
  predictions: {
    id: 'predictions',
    on: 'iris',
    kind: 'Prediction markets',
    words: 'odds events election bets',
    plugins: [
      {
        id: 'kalshi-market-connector',
        name: 'Kalshi',
        logo: '/logos/kalshi.webp',
        desktopOnly: true,
      },
      {
        id: 'polymarket-market-connector',
        name: 'Polymarket',
        logo: '/logos/polymarket.webp',
        note: 'Settled in USDC',
      },
      {
        id: 'pairlens-predictions',
        name: 'Pairlens Predictions',
        logo: '/logos/pairlens-predictions.svg',
        panels: 13,
        boards: 4,
      },
    ],
  },
  nfts: {
    id: 'nfts',
    on: 'gold',
    kind: 'NFTs',
    words: 'collections art seaport',
    plugins: [
      {
        id: 'opensea-nft-connector',
        name: 'OpenSea',
        logo: '/logos/opensea.webp',
        note: 'Buy, list and make offers',
      },
      {
        id: 'coingecko-nft-provider',
        name: 'CoinGecko NFT',
        logo: '/logos/coingecko.webp',
        note: 'Floor price, volume, holders',
      },
      {
        id: 'pairlens-nfts',
        name: 'Pairlens NFTs',
        logo: '/logos/pairlens-nfts.svg',
        panels: 15,
        boards: 4,
      },
    ],
  },
  ai: {
    id: 'ai-byok',
    on: 'cream',
    kind: 'Your AI',
    words: 'llm assistant inference key',
    plugins: [
      {
        id: 'chatgpt-inference',
        name: 'ChatGPT',
        on: 'green',
        logo: '/logos/openai.webp',
        note: 'Your own plan',
        desktopOnly: true,
      },
      {
        id: 'openai-inference',
        name: 'OpenAI',
        on: 'green',
        logo: '/logos/openai.webp',
        note: 'GPT models',
      },
      {
        id: 'anthropic-inference',
        name: 'Anthropic',
        on: 'orange',
        logo: '/logos/anthropic.webp',
        note: 'Claude models',
      },
      {
        id: 'gemini-inference',
        name: 'Google Gemini',
        on: 'cyan',
        logo: '/logos/gemini.webp',
      },
      {
        id: 'xai-inference',
        name: 'xAI Grok',
        on: 'gold',
        logo: '/logos/xai.webp',
      },
      {
        id: 'deepseek-inference',
        name: 'DeepSeek',
        on: 'iris',
        logo: '/logos/deepseek.webp',
      },
      {
        id: 'groq-inference',
        name: 'Groq',
        on: 'magenta',
        logo: '/logos/groq.webp',
      },
      {
        id: 'openrouter-inference',
        name: 'OpenRouter',
        on: 'gold',
        logo: '/logos/openrouter.webp',
        note: 'Hundreds of models',
      },
      {
        id: 'local-inference',
        name: 'Local model',
        on: 'green',
        logo: '/logos/local-model.svg',
        note: 'Ollama, LM Studio',
      },
      {
        id: 'tavily-search',
        name: 'Tavily',
        on: 'cyan',
        logo: '/logos/tavily.webp',
        note: 'Web search',
      },
      {
        id: 'exa-search',
        name: 'Exa',
        on: 'magenta',
        logo: '/logos/exa.webp',
        note: 'Web search',
      },
    ],
  },
  themes: {
    id: 'themes',
    on: 'cream',
    kind: 'Theme',
    words: 'colors colours dark light look skin',
    plugins: THEMES.map((theme) => ({
      id: theme.id,
      name: theme.name,
      on: theme.main as Plugin['on'],
      logo: themeMark(theme.dark),
    })),
  },
  /** The ones that run the terminal itself. Search finds them; the shelf only
   * mentions them, because nobody chooses them. */
  core: {
    id: 'core',
    on: 'green',
    kind: 'Built in',
    words: 'core essential',
    plugins: [
      {
        id: 'pairlens-core',
        name: 'Pairlens Core',
        logo: '/logos/pairlens-core.webp',
        note: 'Charts, order books, trade entry, watchlists. 25 panels.',
      },
      {
        id: 'pairlens-intelligence',
        name: 'Pairlens Cloud',
        logo: '/logos/pairlens-cloud.svg',
        note: 'Search, symbol logos, news and liquidation data. 10 panels.',
      },
      {
        id: 'user-indicators',
        name: 'My Indicators',
        logo: '/logos/my-indicators.svg',
        note: 'The Python indicators you write yourself.',
      },
      {
        id: 'pairlens-community',
        name: 'Pairlens Community',
        logo: '/logos/pairlens-community.svg',
        note: 'Boards that other traders share.',
      },
    ],
  },
} satisfies Record<string, Family>

const ALL: ReadonlyArray<Family> = Object.values(FAMILIES)

/** Where the id would make a worse address than its name. */
const ADDRESSED: Record<string, string> = {
  'gate-market-connector': 'gate-io',
  'cryptocom-market-connector': 'crypto-com',
  'bsc-dex-connector': 'bnb-chain',
  'memecoin-data-provider': 'memecoin-feed',
  'coingecko-nft-provider': 'coingecko-nft',
  'deribit-options-provider': 'deribit-options',
  'local-inference': 'local-model',
  'pairlens-cex-futures': 'pairlens-futures',
  'pairlens-intelligence': 'pairlens-cloud',
  'user-indicators': 'my-indicators',
  pairlens: 'pairlens-theme',
}

/** The page of a plugin is /plugins/ and this. People share these and search
 * engines keep them, so one that is out there never changes. */
export const slugOf = (id: string): string =>
  ADDRESSED[id] ??
  id.replace(
    /-(?:(?:market|dex|nft|bridge)-connector|(?:data|rpc)-provider|inference|search|liquidations)$/,
    '',
  )

export const familyOf = (id: string): Family =>
  ALL.find(({ plugins }) => plugins.some((it) => it.id === id)) ?? FAMILIES.core

export const PLUGINS: ReadonlyArray<Plugin> = ALL.flatMap(
  ({ plugins }) => plugins,
)
export const TOTAL = PLUGINS.length
export const DESKTOP_ONLY = PLUGINS.filter((it) => it.desktopOnly).length

/** The line under a plugin's name. */
export function noteOf(plugin: Plugin, board = 'ready-made boards'): string {
  const { note, desktopOnly, panels, boards } = plugin
  if (panels) return `${panels} panels, ${boards} ${board}`
  if (!desktopOnly) return note ?? ''
  return note ? `${note}, desktop app` : 'Desktop app'
}

/** The ground that the page of a plugin opens on. */
export const colorOf = (plugin: Plugin, family = familyOf(plugin.id)) =>
  plugin.on ?? (family.on === 'cream' ? 'iris' : family.on)

/** What a link to the page of a plugin needs. The page opens out of the link in
 * its own colour, and its logo comes along (scripts/page-turn.ts). */
export const linkTo = (plugin: Plugin) => ({
  href: `/plugins/${slugOf(plugin.id)}`,
  'data-page': plugin.name,
  'data-page-on': colorOf(plugin),
})

export interface Found {
  plugin: Plugin
  on: Family['on']
  note: string
}

const INDEX: ReadonlyArray<Found & { text: string }> = ALL.flatMap((family) =>
  family.plugins.map((plugin) => {
    const own = noteOf(plugin)
    const note =
      family.id === 'core' ? own : [family.kind, own].filter(Boolean).join('. ')
    return {
      plugin,
      on: family.on,
      note,
      text: ` ${plugin.name} ${family.kind} ${own} ${family.words}`.toLowerCase(),
    }
  }),
)

/** Plugins where every typed word starts a word of theirs, or sits anywhere
 * inside one once it is three letters long. */
export function findPlugins(typed: string): ReadonlyArray<Found> {
  const words = typed.trim().toLowerCase().split(/\s+/)
  return INDEX.filter(({ text }) =>
    words.every(
      (word) =>
        text.includes(` ${word}`) || (word.length > 2 && text.includes(word)),
    ),
  )
}
