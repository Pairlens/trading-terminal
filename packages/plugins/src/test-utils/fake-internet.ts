// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The places that trade and are not a ccxt exchange: a broker, the prediction
 * markets, and the swap services a wallet signs for.
 *
 * `order-wire.ts` taps a ccxt class. These have none, or one that needs a
 * market looked up first, so here the whole internet is replaced: `answer`
 * goes in as `fetch`, replies to the lookups, and keeps every order in `sent`
 * the way the place it went to reads it. An order gets no further than that,
 * so nothing here is ever signed for a chain or filled.
 *
 * An address nobody wrote down throws. A lookup that is new to a connector
 * should be read here, not let through.
 */
import { EVM_CHAINS } from '../evm-dex-connector/chains'
import { kalshiNo, kalshiSays } from './fake-kalshi'
import { readArrived } from './order-reader'
import { READ_NOT_SENT } from './order-wire'
import type { ArrivedOrder } from './order-reader'

/** What an order of 1 costs on every pair here. */
export const FAKE_PRICE = 200

/** One event with two outcomes, as Polymarket lists it. */
export const POLYMARKET_OUTCOMES = { YES: '111', NO: '222' }
const POLYMARKET_MARKET = {
  id: '2',
  question: 'Will BTC hit 150k',
  conditionId: `0x${'ab'.repeat(32)}`,
  slug: 'will-btc-hit-150k',
  outcomes: '["Yes","No"]',
  outcomePrices: '["0.4","0.6"]',
  clobTokenIds: JSON.stringify(Object.values(POLYMARKET_OUTCOMES)),
  active: true,
  closed: false,
  enableOrderBook: true,
  acceptingOrders: true,
  orderPriceMinTickSize: 0.01,
  orderMinSize: 5,
  negRisk: false,
  endDate: '2099-12-31T00:00:00Z',
}
const POLYMARKET_EVENT = {
  id: '1',
  slug: POLYMARKET_MARKET.slug,
  title: POLYMARKET_MARKET.question,
  active: true,
  closed: false,
  endDate: POLYMARKET_MARKET.endDate,
  markets: [POLYMARKET_MARKET],
}

const SOLANA_TOKENS = [
  {
    id: 'So11111111111111111111111111111111111111112',
    symbol: 'SOL',
    name: 'Wrapped SOL',
    decimals: 9,
  },
  {
    id: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    symbol: 'USDC',
    name: 'USD Coin',
    decimals: 6,
  },
]

type Token = { address: string; decimals: number; money: boolean }

const TOKENS = new Map<string, Token>()
const know = (address: string, decimals: number, money: boolean) =>
  TOKENS.set(address.toLowerCase(), { address, decimals, money })
for (const { id, symbol, decimals } of SOLANA_TOKENS) {
  know(id, decimals, symbol === 'USDC')
}
for (const { wrappedNativeAddress, quote } of Object.values(EVM_CHAINS)) {
  know(wrappedNativeAddress, 18, false)
  know(quote.address, quote.decimals, true)
}

function token(address: unknown): Token {
  const found = TOKENS.get(String(address).toLowerCase())
  if (!found) throw new Error(`nobody knows the token ${String(address)}`)
  return found
}

/** Whole tokens out of the units a chain counts in. */
const whole = (units: unknown, { decimals }: Token) =>
  Number(units) / 10 ** decimals

export type SwapOrder = ArrivedOrder & { slippageBps?: number }

/** A swap spends all it is given. That is its size, in the token it spends. */
function readSwap(from: unknown, amount: unknown): SwapOrder {
  const spent = token(from)
  return {
    paper: false,
    type: 'market',
    side: spent.money ? 'buy' : 'sell',
    size: whole(amount, spent),
    counts: spent.money ? 'money' : 'coins',
  }
}

/** An order that rests on-chain gives one amount for another. */
function readResting(
  gives: unknown,
  gets: unknown,
  making: unknown,
  taking: unknown,
): SwapOrder {
  const given = whole(making, token(gives))
  const got = whole(taking, token(gets))
  const buy = token(gives).money
  const [coins, money] = buy ? [got, given] : [given, got]
  return {
    paper: false,
    type: 'limit',
    side: buy ? 'buy' : 'sell',
    size: coins,
    counts: 'coins',
    price: money / coins,
  }
}

export type SentOrder = SwapOrder & { market: string; outcome?: string }

export function fakeInternet() {
  const sent: Array<SentOrder> = []

  const reply = (url: URL, method: string, body: any): unknown => {
    const { host, pathname, searchParams } = url
    const at = `${method} ${pathname}`
    const order = (arrived: SentOrder) => {
      sent.push(arrived)
      throw new Error(READ_NOT_SENT)
    }

    if (host.endsWith('alpaca.markets')) {
      if (at !== 'POST /v2/orders') return {}
      return order({
        market: 'alpaca',
        ...readArrived('alpaca', {
          via: 'rest',
          host,
          path: pathname,
          headers: {},
          body,
        }),
      })
    }

    if (host.includes('kalshi')) {
      if (method === 'GET') return kalshiSays(pathname)
      const no = kalshiNo(400, 'invalid_order', READ_NOT_SENT)
      if (at !== 'POST /trade-api/v2/portfolio/events/orders') return no
      // Kalshi has one book per market. A NO is bought by selling the YES.
      sent.push({
        market: 'kalshi',
        outcome: body.ticker,
        paper: host.includes('demo'),
        side: { bid: 'buy', ask: 'sell' }[body.side as string] as 'buy',
        type: 'limit',
        size: Number(body.count),
        counts: 'contracts',
        price: Number(body.price),
      })
      return no
    }

    if (host === 'gamma-api.polymarket.com') {
      return pathname === '/markets'
        ? [POLYMARKET_MARKET]
        : { events: [POLYMARKET_EVENT] }
    }
    if (host === 'clob.polymarket.com') {
      if (pathname.startsWith('/auth/')) {
        return { apiKey: 'key', secret: 'c2VjcmV0', passphrase: 'pass' }
      }
      if (at !== 'POST /order') {
        return {
          bids: [{ price: '0.39', size: '1000' }],
          asks: [{ price: '0.41', size: '1000' }],
        }
      }
      const { side, tokenId, makerAmount, takerAmount } = body.order
      const buy = side === 'BUY'
      const [money, contracts] = buy
        ? [makerAmount, takerAmount]
        : [takerAmount, makerAmount]
      return order({
        market: 'polymarket',
        outcome: tokenId,
        paper: false,
        side: buy ? 'buy' : 'sell',
        type: { GTC: 'limit', FOK: 'market', FAK: 'market' }[
          body.orderType as string
        ] as 'limit',
        size: Number(contracts) / 1e6,
        counts: 'contracts',
        price: money / contracts,
      })
    }

    if (host === 'lite-api.jup.ag') {
      if (pathname.startsWith('/tokens/')) return SOLANA_TOKENS
      if (pathname === '/swap/v1/quote') {
        const asked = Object.fromEntries(searchParams)
        sent.push({
          market: 'jupiter',
          ...readSwap(asked['inputMint'], asked['amount']),
          slippageBps: Number(asked['slippageBps']),
        })
        return {
          ...asked,
          slippageBps: Number(asked['slippageBps']),
          inAmount: asked['amount'],
          outAmount: '1000000',
          otherAmountThreshold: '1000000',
          priceImpactPct: '0',
          routePlan: [],
        }
      }
      if (pathname === '/trigger/v1/createOrder') {
        const { inputMint, outputMint, params } = body
        return order({
          market: 'jupiter',
          ...readResting(
            inputMint,
            outputMint,
            params.makingAmount,
            params.takingAmount,
          ),
        })
      }
      // Anything after the quote builds the transaction to sign.
      throw new Error(READ_NOT_SENT)
    }

    if (host === 'aggregator-api.kyberswap.com') {
      const slug = pathname.split('/')[1]
      const chain = Object.values(EVM_CHAINS).find((c) => c.kyberSlug === slug)
      if (method === 'POST') {
        sent.at(-1)!.slippageBps = body.slippageTolerance
        throw new Error(READ_NOT_SENT)
      }
      const asked = Object.fromEntries(searchParams)
      sent.push({
        market: chain!.market,
        ...readSwap(asked['tokenIn'], asked['amountIn']),
      })
      return {
        code: 0,
        data: {
          routeSummary: { ...asked, amountOut: '1000000' },
          routerAddress: '0x6131B5fae19EA4f9D964eAc0408E4408b66337b5',
        },
      }
    }
    if (host === 'limit-order.kyberswap.com') {
      if (method === 'GET') {
        return {
          code: 0,
          data: { latest: '0x227B0c196eA8db17A665EA6824D972A64202E936' },
        }
      }
      const { chainId, makerAsset, takerAsset, makingAmount, takingAmount } =
        body
      return order({
        market: Object.values(EVM_CHAINS).find(
          (chain) => String(chain.chainId) === chainId,
        )!.market,
        ...readResting(makerAsset, takerAsset, makingAmount, takingAmount),
      })
    }

    // A chain's own node, asked if the wallet already lets a contract spend.
    if (body?.jsonrpc) {
      return {
        jsonrpc: '2.0',
        id: body.id,
        result: body.method === 'eth_call' ? `0x${'f'.repeat(64)}` : '0x1',
      }
    }

    throw new Error(`fake internet: nothing answers ${method} ${url.href}`)
  }

  const answer = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const request = new Request(input, init)
    const text = await request.text()
    const said = reply(
      new URL(request.url),
      request.method,
      text ? JSON.parse(text) : undefined,
    )
    return said instanceof Response ? said : Response.json(said)
  }

  return { sent, answer }
}
