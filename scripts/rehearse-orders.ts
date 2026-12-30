// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every kind of order once, with a key of a demo account.
 *
 *   bun run rehearse okx --country ES
 *
 * An exchange moves to our own library after this has gone through. The key is
 * read from the variables the command line uses (OKX_API_KEY, OKX_API_SECRET,
 * OKX_PASSPHRASE), from the shell or from `.env.local`. It has to be a key of
 * the exchange's test network: the orders are marked as paper, so an exchange
 * refuses them with any other. What is done is in `rehearsal.ts`.
 *
 * It takes the first pair the account has the money for. `--pair` and
 * `--futures-pair` take another, and `--only spot` leaves the futures out.
 *
 * Kraken, KuCoin, Coinbase, MEXC and Upbit have no test network, so there it is a
 * key of a real account. The orders go there to be looked over, and none of them is
 * placed.
 * Bitfinex takes a key of a paper trading sub-account, which is made on its site.
 * Kalshi takes a key made on demo.kalshi.co. `--pair` is an answer there, such as
 * KXFED-27JAN-T5.00, and without one it is the question about bitcoin that is open.
 * Crypto.com gives a key of its test network to companies it invites, and to nobody else.
 */
import { parseArgs } from 'node:util'
import { readKeys } from '../apps/cli/src/keys'
import {
  binanceFuturesMarketConnectorManifest,
  binanceMarketConnectorManifest,
  createBinanceFuturesMarketConnectorPlugin,
  createBinanceMarketConnectorPlugin,
} from '../packages/plugins/src/exchange-connector/binance'
import {
  bitgetMarketConnectorManifest,
  createBitgetMarketConnectorPlugin,
} from '../packages/plugins/src/exchange-connector/bitget'
import {
  bybitFuturesMarketConnectorManifest,
  bybitMarketConnectorManifest,
  createBybitFuturesMarketConnectorPlugin,
  createBybitMarketConnectorPlugin,
} from '../packages/plugins/src/exchange-connector/bybit'
import {
  createHyperliquidMarketConnectorPlugin,
  hyperliquidMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/hyperliquid'
import {
  createKrakenFuturesMarketConnectorPlugin,
  createKrakenMarketConnectorPlugin,
  krakenFuturesMarketConnectorManifest,
  krakenMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/kraken'
import {
  createKucoinFuturesMarketConnectorPlugin,
  createKucoinMarketConnectorPlugin,
  kucoinFuturesMarketConnectorManifest,
  kucoinMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/kucoin'
import {
  coinbaseMarketConnectorManifest,
  createCoinbaseMarketConnectorPlugin,
} from '../packages/plugins/src/exchange-connector/coinbase'
import {
  createGateMarketConnectorPlugin,
  gateMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/gate'
import {
  createKalshiMarketConnectorPlugin,
  kalshiMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/kalshi'
import {
  bitfinexMarketConnectorManifest,
  createBitfinexMarketConnectorPlugin,
} from '../packages/plugins/src/exchange-connector/bitfinex'
import {
  createCryptocomMarketConnectorPlugin,
  cryptocomMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/cryptocom'
import {
  createHtxMarketConnectorPlugin,
  htxMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/htx'
import {
  createMexcMarketConnectorPlugin,
  mexcMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/mexc'
import {
  createOkxFuturesMarketConnectorPlugin,
  createOkxMarketConnectorPlugin,
  okxFuturesMarketConnectorManifest,
  okxMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/okx'
import {
  createUpbitMarketConnectorPlugin,
  upbitMarketConnectorManifest,
} from '../packages/plugins/src/exchange-connector/upbit'
import {
  REHEARSAL_ACCOUNT,
  haveLookedOver,
  openQuestion,
  pairFor,
  rehearse,
} from '../packages/plugins/src/__tests__/live/rehearsal'
import type { Step } from '../packages/plugins/src/__tests__/live/rehearsal'

const EXCHANGES = {
  binance: [
    {
      market: 'binance',
      kind: 'spot',
      pairs: ['BTC-USDT', 'BTC-USDC', 'BTC-EUR'],
      create: () =>
        createBinanceMarketConnectorPlugin(binanceMarketConnectorManifest),
      brackets: true,
    },
    {
      market: 'binance-futures',
      kind: 'perp',
      pairs: ['BTC-USDT-USDT', 'BTC-USDC-USDC'],
      create: () =>
        createBinanceFuturesMarketConnectorPlugin(
          binanceFuturesMarketConnectorManifest,
        ),
      // Coins. An order takes a hundred dollars at least.
      contracts: { 'BTC-USDT-USDT': '0.003', 'BTC-USDC-USDC': '0.003' },
    },
  ],
  bitget: [
    {
      market: 'bitget',
      kind: 'spot',
      pairs: ['BTC-USDT', 'BTC-USDC'],
      create: () =>
        createBitgetMarketConnectorPlugin(bitgetMarketConnectorManifest),
    },
  ],
  bybit: [
    {
      market: 'bybit',
      kind: 'spot',
      pairs: ['BTC-USDT', 'BTC-USDC'],
      create: () =>
        createBybitMarketConnectorPlugin(bybitMarketConnectorManifest),
      exitsOnOrder: 'limit',
    },
    {
      market: 'bybit-futures',
      kind: 'perp',
      pairs: ['BTC-USDT-USDT'],
      create: () =>
        createBybitFuturesMarketConnectorPlugin(
          bybitFuturesMarketConnectorManifest,
        ),
      // One contract is one coin there.
      contracts: { 'BTC-USDT-USDT': '0.002' },
      exitsOnOrder: true,
    },
  ],
  bitfinex: [
    {
      market: 'bitfinex',
      kind: 'spot',
      pairs: ['BTC-USD', 'BTC-USDT'],
      create: () =>
        createBitfinexMarketConnectorPlugin(bitfinexMarketConnectorManifest),
    },
  ],
  cryptocom: [
    {
      market: 'cryptocom',
      kind: 'spot',
      pairs: ['BTC-USD'],
      create: () =>
        createCryptocomMarketConnectorPlugin(cryptocomMarketConnectorManifest),
    },
  ],
  htx: [
    {
      market: 'htx',
      kind: 'spot',
      pairs: ['BTC-USDT'],
      create: () => createHtxMarketConnectorPlugin(htxMarketConnectorManifest),
    },
  ],
  hyperliquid: [
    {
      market: 'hyperliquid',
      kind: 'perp',
      pairs: ['BTC-USDC-USDC'],
      create: () =>
        createHyperliquidMarketConnectorPlugin(
          hyperliquidMarketConnectorManifest,
        ),
      // One contract is one coin there.
      contracts: { 'BTC-USDC-USDC': '0.001' },
      exitsOnOrder: true,
    },
  ],
  kalshi: [
    {
      market: 'kalshi',
      kind: 'outcome',
      pairs: [],
      create: () =>
        createKalshiMarketConnectorPlugin(kalshiMarketConnectorManifest),
      contracts: {},
    },
  ],
  kraken: [
    {
      market: 'kraken',
      kind: 'spot',
      pairs: ['BTC-EUR', 'BTC-USD', 'BTC-USDT'],
      create: () =>
        createKrakenMarketConnectorPlugin(krakenMarketConnectorManifest),
      onlyLooksOver: true,
    },
    {
      market: 'kraken-futures',
      kind: 'perp',
      pairs: ['BTC-USD-USD'],
      create: () =>
        createKrakenFuturesMarketConnectorPlugin(
          krakenFuturesMarketConnectorManifest,
        ),
      // One contract is one coin there.
      contracts: { 'BTC-USD-USD': '0.001' },
      onlyLooksOver: true,
    },
  ],
  kucoin: [
    {
      market: 'kucoin',
      kind: 'spot',
      pairs: ['BTC-USDC', 'BTC-USDT', 'BTC-EUR'],
      create: () =>
        createKucoinMarketConnectorPlugin(kucoinMarketConnectorManifest),
      onlyLooksOver: true,
      noTriggers: true,
    },
    {
      market: 'kucoin-futures',
      kind: 'perp',
      pairs: ['BTC-USDT-USDT'],
      create: () =>
        createKucoinFuturesMarketConnectorPlugin(
          kucoinFuturesMarketConnectorManifest,
        ),
      onlyLooksOver: true,
    },
  ],
  coinbase: [
    {
      market: 'coinbase',
      kind: 'spot',
      pairs: ['BTC-EUR', 'BTC-USD'],
      create: () =>
        createCoinbaseMarketConnectorPlugin(coinbaseMarketConnectorManifest),
      onlyLooksOver: true,
      stopsAtLimit: true,
    },
  ],
  gate: [
    {
      market: 'gate',
      kind: 'spot',
      pairs: ['BTC-USDT'],
      create: () =>
        createGateMarketConnectorPlugin(gateMarketConnectorManifest),
    },
  ],
  mexc: [
    {
      market: 'mexc',
      kind: 'spot',
      pairs: ['BTC-USDC', 'BTC-USDT'],
      create: () =>
        createMexcMarketConnectorPlugin(mexcMarketConnectorManifest),
      onlyLooksOver: true,
      noTriggers: true,
    },
  ],
  upbit: [
    {
      market: 'upbit',
      kind: 'spot',
      pairs: ['BTC-USDT', 'USDT-IDR', 'USDT-THB', 'USDT-SGD'],
      create: () =>
        createUpbitMarketConnectorPlugin(upbitMarketConnectorManifest),
      onlyLooksOver: true,
      noTriggers: true,
    },
  ],
  okx: [
    {
      market: 'okx',
      kind: 'spot',
      // An account in Europe has no USDT there.
      pairs: ['BTC-USDT', 'BTC-USDC', 'BTC-EUR'],
      create: () => createOkxMarketConnectorPlugin(okxMarketConnectorManifest),
      brackets: true,
      exitsOnOrder: true,
    },
    {
      market: 'okx-futures',
      kind: 'perp',
      // An account in Europe trades the ones in dollars, and no others.
      pairs: ['BTC-USDT-USDT', 'BTC-USD-USD'],
      create: () =>
        createOkxFuturesMarketConnectorPlugin(
          okxFuturesMarketConnectorManifest,
        ),
      // A hundredth of a bitcoin.
      contracts: { 'BTC-USDT-USDT': '1', 'BTC-USD-USD': '100' },
      exitsOnOrder: true,
    },
  ],
} as const

/**
 * Whether a web page may send a key there. A browser asks that first, without
 * the key, and so does this: some exchanges only say it to certain countries.
 */
const WEB_PAGES: Record<
  string,
  { header: string; urls: Array<string>; prices?: string }
> = {
  bybit: {
    header: 'x-bapi-api-key',
    urls: [
      'https://api.bybit.com/v5/order/create',
      'https://api.bybit.com/v5/order/realtime',
      'https://api.bybit.eu/v5/order/create',
      'https://api.bybit.eu/v5/order/realtime',
      'https://api-testnet.bybit.com/v5/order/create',
    ],
    prices: 'https://api.bybit.eu/v5/market/time',
  },
  binance: {
    header: 'x-mbx-apikey',
    urls: [
      'https://api.binance.com/api/v3/order',
      'https://api.binance.com/api/v3/account',
      'https://demo-api.binance.com/api/v3/order',
      'https://fapi.binance.com/fapi/v1/order',
      'https://fapi.binance.com/fapi/v1/algoOrder',
      'https://fapi.binance.com/fapi/v1/openOrders',
      'https://fapi.binance.com/fapi/v3/account',
      'https://fapi.binance.com/fapi/v1/listenKey',
      'https://demo-fapi.binance.com/fapi/v1/order',
    ],
  },
}

async function mayWebPagesAsk(url: string, header: string): Promise<string> {
  const { status, headers } = await fetch(url, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://example.com',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': header,
    },
  })
  const origin = headers.get('access-control-allow-origin')
  const allowed = headers.get('access-control-allow-headers') ?? ''
  const lets =
    status < 300 &&
    (origin === '*' || origin === 'https://example.com') &&
    (allowed === '*' || allowed.toLowerCase().includes(header))
  return `${lets ? 'yes' : 'no'} (${status}, origin ${origin}, headers ${allowed || null})`
}

/** A question without a key is not asked for first, only for its answer. */
async function mayWebPagesRead(url: string): Promise<string> {
  const { status, headers } = await fetch(url, {
    headers: { Origin: 'https://example.com' },
  })
  const origin = headers.get('access-control-allow-origin')
  const lets = origin === '*' || origin === 'https://example.com'
  return `${lets ? 'yes' : 'no'} (${status}, origin ${origin})`
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    country: { type: 'string' },
    pair: { type: 'string' },
    'futures-pair': { type: 'string' },
    only: { type: 'string' },
  },
})
const [exchange = ''] = positionals
const country = values.country?.toUpperCase()

if (!(exchange in EXCHANGES) || !country) {
  console.error(
    `bun run rehearse <${Object.keys(EXCHANGES).join('|')}> --country ES\n` +
      '  --pair, --futures-pair   a market of your own choice\n' +
      '  --only spot|perp         one half',
  )
  process.exit(2)
}

const all: Array<Step> = []
const leftOut: Array<string> = []
for (const part of EXCHANGES[exchange as keyof typeof EXCHANGES]) {
  if (values.only && values.only !== part.kind) continue
  const { create, pairs, ...about } = part
  const contracts: Record<string, string> =
    'contracts' in part ? part.contracts : {}
  const chosen = part.kind === 'perp' ? values['futures-pair'] : values.pair
  console.log(`\n${part.market}, on paper`)
  const plugin = create()
  await plugin.initialize?.({
    ...readKeys(part.market, exchange, {}),
    credentialId: REHEARSAL_ACCOUNT,
    mode: 'paper',
    country,
  })
  try {
    if ('onlyLooksOver' in part) {
      all.push(
        ...(await haveLookedOver({
          ...about,
          contracts: contracts[chosen ?? pairs[0]],
          plugin,
          pair: chosen ?? pairs[0],
          country,
          say: console.log,
        })),
      )
      continue
    }
    const account = { plugin, market: part.market, country }
    if (part.kind === 'outcome') {
      const pair = chosen ?? (await openQuestion(account))
      console.log(`  With ${pair}`)
      const say = console.log
      all.push(...(await rehearse({ ...about, plugin, pair, country, say })))
      continue
    }
    const { pair, has } = await pairFor(account, chosen ? [chosen] : pairs)
    console.log(`  In the account: ${has}`)
    if (!pair) {
      const wanted = (chosen ? [chosen] : pairs).join(', ')
      console.log(`  Not enough of the money that these are paid in: ${wanted}`)
      leftOut.push(part.market)
      continue
    }
    console.log(`  With ${pair}`)
    all.push(
      ...(await rehearse({
        ...about,
        contracts: contracts[pair],
        plugin,
        pair,
        country,
        say: console.log,
      })),
    )
  } catch (error) {
    // Mostly a key that is wrong, which the exchange says in a sentence.
    console.log(`✗ ${error instanceof Error ? error.message : String(error)}`)
    leftOut.push(part.market)
  } finally {
    await plugin.destroy?.()
  }
}

const pages = WEB_PAGES[exchange]
if (pages) {
  console.log('\nMay a web page send a key there?')
  for (const url of pages.urls) {
    const said = await mayWebPagesAsk(url, pages.header).catch(String)
    console.log(`  ${url}\n    ${said}`)
  }
  if (pages.prices) {
    console.log('\nMay a web page read a price there?')
    const said = await mayWebPagesRead(pages.prices).catch(String)
    console.log(`  ${pages.prices}\n    ${said}`)
  }
}

const failed = all.filter(({ ok }) => !ok)
console.log(
  failed.length === 0
    ? `\n${all.length} steps went through.`
    : `\n${failed.length} of ${all.length} steps did not go through.`,
)
if (leftOut.length > 0) console.log(`Not tried: ${leftOut.join(', ')}.`)
process.exit(failed.length + leftOut.length === 0 ? 0 : 1)
