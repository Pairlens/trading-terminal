// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * OKX, as far as a browser needs it to connect an account and place an order.
 * Nothing leaves the machine: every request to okx.com is answered here, and
 * every order is kept for the test to read.
 */
import type { BrowserContext, WebSocketRoute } from '@playwright/test'

/** What an order said when it arrived. */
export type SentOrder = {
  /** The header OKX reads to tell a practice order from a real one. */
  paper: boolean
  body: Record<string, unknown>
}

export const PRICE = 60_000

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const instrument = {
  SPOT: {
    instType: 'SPOT',
    instId: 'BTC-USDT',
    baseCcy: 'BTC',
    quoteCcy: 'USDT',
    lotSz: '0.00000001',
    minSz: '0.00001',
  },
  SWAP: {
    instType: 'SWAP',
    instId: 'BTC-USDT-SWAP',
    uly: 'BTC-USDT',
    instFamily: 'BTC-USDT',
    settleCcy: 'USDT',
    ctType: 'linear',
    ctVal: '0.01',
    ctMult: '1',
    ctValCcy: 'BTC',
    lotSz: '0.01',
    minSz: '0.01',
  },
}

const quote = (instId: string) => ({
  instId,
  last: String(PRICE),
  askPx: String(PRICE + 1),
  bidPx: String(PRICE - 1),
  open24h: String(PRICE),
  ts: String(Date.now()),
})

/** What OKX answers a read with, by the end of the address. */
function answer({ pathname, searchParams }: URL): Array<unknown> {
  const now = Date.now()
  if (pathname.endsWith('/public/instruments')) {
    const listed =
      instrument[searchParams.get('instType') as keyof typeof instrument]
    if (!listed) return []
    const bitcoin = { ...listed, tickSz: '0.1', lever: '100', state: 'live' }
    // A second coin, to hold against the first.
    return listed.instType === 'SPOT'
      ? [bitcoin, { ...bitcoin, instId: 'ETH-USDT', baseCcy: 'ETH' }]
      : [bitcoin]
  }
  if (pathname.endsWith('candles')) {
    // Bitcoin stands still, ether climbs a tenth.
    const climbs = searchParams.get('instId') === 'ETH-USDT'
    return Array.from({ length: 100 }, (_, i) => {
      const price = climbs ? PRICE * (1.1 - i / 990) : PRICE
      return [now - (now % 900_000) - i * 900_000, price, price + 50]
        .concat(price - 50, price, 10, 600_000, 600_000, 1)
        .map(String)
    })
  }
  if (/\/market\/tickers?$/.test(pathname)) {
    return [quote(searchParams.get('instId') ?? 'BTC-USDT')]
  }
  if (pathname.endsWith('/account/balance')) {
    const held = (ccy: string, amount: string) => ({
      ccy,
      availBal: amount,
      availEq: amount,
      cashBal: amount,
      eq: amount,
      frozenBal: '0',
    })
    return [{ details: [held('USDT', '90000'), held('BTC', '2')] }]
  }
  if (pathname.endsWith('/account/config')) return [{ posMode: 'net_mode' }]
  if (pathname.endsWith('/public/time')) return [{ ts: String(now) }]
  return []
}

/** A trade that went through, as OKX tells the account that made it. */
export type Fill = {
  side: 'buy' | 'sell'
  size: string
  price: number
  /** In the perpetual, where the size is a number of contracts. */
  perpetual?: boolean
}

const filled = ({ side, size, price, perpetual }: Fill, id: string) => ({
  instType: perpetual ? 'SWAP' : 'SPOT',
  instId: perpetual ? 'BTC-USDT-SWAP' : 'BTC-USDT',
  ordId: id,
  side,
  ordType: 'market',
  state: 'filled',
  sz: size,
  px: '',
  accFillSz: size,
  avgPx: String(price),
  tgtCcy: perpetual ? '' : 'base_ccy',
  reduceOnly: 'false',
  clOrdId: '',
  source: '',
  fee: '0',
  feeCcy: 'USDT',
  cTime: String(Date.now()),
  uTime: String(Date.now()),
})

/**
 * A socket that lets everyone in it is told to, and keeps saying the price.
 * `accounts` collects the ways to tell somebody signed in about their orders.
 */
function answerSocket(
  socket: WebSocketRoute,
  accounts: Set<(order: ReturnType<typeof filled>) => void>,
  letIn: () => boolean,
  open: () => boolean,
) {
  const priced = new Map<string, { channel: string; instId: string }>()
  const ticks = setInterval(() => {
    if (!open()) return
    for (const arg of priced.values()) {
      socket.send(JSON.stringify({ arg, data: [quote(arg.instId)] }))
    }
  }, 500)
  const told = new Set<(order: ReturnType<typeof filled>) => void>()
  socket.onClose(() => {
    clearInterval(ticks)
    for (const tell of told) accounts.delete(tell)
  })
  socket.onMessage((message) => {
    if (message === 'ping') return socket.send('pong')
    const { op, args = [] } = JSON.parse(String(message))
    if (op === 'login') {
      return socket.send(
        JSON.stringify(
          letIn()
            ? { event: 'login', code: '0' }
            : { event: 'error', code: '60009', msg: 'Login failed.' },
        ),
      )
    }
    for (const arg of args) {
      socket.send(JSON.stringify({ event: op, arg }))
      if (arg.channel === 'orders') {
        const tell = (order: ReturnType<typeof filled>) =>
          socket.send(JSON.stringify({ arg, data: [order] }))
        told.add(tell)
        accounts.add(tell)
      }
      if (arg.channel !== 'tickers') continue
      if (op === 'subscribe') priced.set(arg.instId, arg)
      else priced.delete(arg.instId)
    }
  })
}

/**
 * Puts it on the other end of okx.com. Hands back what is sent there. With
 * `priced` off nobody hears a price until `startPrices`.
 */
export async function fakeOkx(
  context: BrowserContext,
  { priced = true }: { priced?: boolean } = {},
) {
  let open = priced
  const orders: Array<SentOrder> = []
  const leverage: Array<Record<string, unknown>> = []
  const accounts = new Set<(order: ReturnType<typeof filled>) => void>()
  let lever = '3'
  let fills = 0
  let refusals = 0
  await context.routeWebSocket(/^wss:\/\/[^/]*okx\.com/, (socket) =>
    answerSocket(
      socket,
      accounts,
      () => refusals-- <= 0,
      () => open,
    ),
  )
  await context.route(/^https:\/\/[^/]*okx\.com\//, (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: cors })
    }
    const say = (data: Array<unknown>) =>
      route.fulfill({ headers: cors, json: { code: '0', msg: '', data } })
    const url = new URL(request.url())
    if (url.pathname.endsWith('/account/leverage-info')) {
      return say([{ lever, mgnMode: 'cross' }])
    }
    if (!open && url.pathname.includes('/market/')) return say([])
    if (request.method() !== 'POST') return say(answer(url))

    const sent = request.postDataJSON()
    // It cancels the orders that wait for a price as a list.
    const body = Array.isArray(sent) ? sent[0] : sent
    if (url.pathname.includes('leverage')) {
      leverage.push(body)
      lever = body.lever
      return say([body])
    }
    orders.push({
      paper: request.headers()['x-simulated-trading'] === '1',
      body,
    })
    return say([{ ordId: String(orders.length), sCode: '0', sMsg: '' }])
  })
  return {
    orders,
    leverage,
    startPrices: () => {
      open = true
    },
    /** Whether the terminal listens to what happens to its orders. */
    listening: () => accounts.size > 0,
    /** How many times over, with more than one window open. */
    listeners: () => accounts.size,
    /** Before the terminal is opened again, which starts over. */
    hangUp: () => accounts.clear(),
    /** Turns away this many sign-ins to the live updates. */
    refuseSignIns(count: number) {
      refusals = count
    },
    /** Something was bought or sold on this account. */
    fill(trade: Fill) {
      const order = filled(trade, `fill-${++fills}`)
      for (const tell of accounts) tell(order)
    },
  }
}
