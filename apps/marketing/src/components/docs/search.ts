// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Finds a page by its name, its address or its one-line description. No AI and
// no server: the list is one small file.

export interface SearchPage {
  id: string
  title: string
  description: string
}

/** Everyday words, and the words our pages use for them. The first one counts
 * the most. */
const MEANS: Record<string, string> = {
  key: 'exchange security',
  keys: 'exchange security',
  buy: 'order place',
  sell: 'order place',
  first: 'quickstart',
  start: 'quickstart introduction',
  chatgpt: 'subscription ai',
  claude: 'ai providers',
  gemini: 'ai providers',
  gpt: 'ai providers',
  phone: 'mobile',
  mobile: 'mobile',
  loss: 'risk guardrails',
  limit: 'risk order',
  limits: 'risk',
  stop: 'order risk',
  stocks: 'equities',
  stock: 'equities',
  shares: 'equities',
  nft: 'nft',
  nfts: 'nft',
  polymarket: 'prediction',
  kalshi: 'prediction',
  odds: 'prediction',
  perps: 'futures',
  leverage: 'futures',
  funding: 'futures',
  demo: 'paper',
  practise: 'paper',
  practice: 'paper',
  fake: 'paper',
  code: 'python source',
  script: 'python',
  indicator: 'indicators python',
  alert: 'alerts',
  telegram: 'alerts',
  wallet: 'wallets dex',
  solana: 'dex wallets memecoins',
  safe: 'security model',
  binance: 'exchange',
  coinbase: 'exchange',
  kraken: 'exchange',
  okx: 'exchange',
  bybit: 'exchange',
  kucoin: 'exchange',
  whale: 'tape sales',
  whales: 'tape sales',
  broken: 'troubleshooting',
  error: 'troubleshooting',
  help: 'troubleshooting',
  install: 'desktop',
  download: 'desktop',
  shortcut: 'keyboard',
  shortcuts: 'keyboard',
  dark: 'settings',
  theme: 'settings',
  themes: 'settings plugins',
  backtest: 'backtesting',
  bot: 'bots',
}

const SKIP = new Set(
  'how do i can my a an the to of on in with is it for and me your own use what'.split(
    ' ',
  ),
)

/** What helps most people, for a search that finds nothing. */
const START = [
  'place-an-order',
  'connect-an-exchange',
  'ai-providers',
  'custom-python-indicators',
]

const SHOWN = 4
/** Below this a page only shares a word like "price" with the question. */
const ENOUGH = 1.4

const split = (text: string): Array<string> =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

const match = (words: Array<string>, word: string): number =>
  words.includes(word)
    ? 1
    : word.length > 1 && words.some((candidate) => candidate.startsWith(word))
      ? 0.7
      : 0

export function findPages(
  pages: ReadonlyArray<SearchPage>,
  query: string,
): Array<SearchPage> {
  const words = split(query).filter((word) => !SKIP.has(word))
  return pages
    .map((page) => {
      const title = split(page.title)
      const id = split(page.id)
      const description = split(page.description)
      let score = 0
      for (const word of words) {
        score +=
          match(title, word) * 10 +
          match(id, word) * 4 +
          match(description, word) * 2
        split(MEANS[word] ?? '').forEach((meaning, index) => {
          score +=
            (match(title, meaning) * 8 +
              match(id, meaning) * 4 +
              match(description, meaning)) /
            (index + 1)
        })
      }
      return { page, score }
    })
    .filter(({ score }) => score >= ENOUGH)
    .sort(
      (a, b) => b.score - a.score || a.page.title.length - b.page.title.length,
    )
    .map(({ page }) => page)
}

/** What the panel under the search box says and shows. */
export function searchPages(
  pages: ReadonlyArray<SearchPage>,
  query: string,
): { summary: string; hits: Array<SearchPage> } {
  const found = findPages(pages, query)
  if (found.length === 0)
    return {
      summary: 'Nothing by that name. These four help most people.',
      hits: START.flatMap((id) => pages.find((page) => page.id === id) ?? []),
    }
  return {
    summary: `${found.length} ${found.length === 1 ? 'page' : 'pages'}`,
    hits: found.slice(0, SHOWN),
  }
}
