// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Hyperliquid, as far as a browser needs it to connect an account and place an
 * order. Nothing leaves the machine: both of its networks are answered here,
 * and everything that was signed is kept for the test to read.
 */
import type { BrowserContext, WebSocketRoute } from '@playwright/test'

export const PRICE = 60_000

/** Made up, both of them. The key signs, and belongs to another address. */
export const HYPERLIQUID = {
  venue: 'Hyperliquid',
  keys: {
    'Wallet address': `0x${'aa'.repeat(20)}`,
    'Private key of an API wallet': `0x${'4c'.repeat(32)}`,
  },
}

/** What was signed, and the network it was for. */
export type Signed = { paper: boolean; action: Record<string, any> }

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const universe = [{ name: 'BTC', szDecimals: 5, maxLeverage: 40 }]
const context = {
  markPx: String(PRICE),
  midPx: String(PRICE),
  oraclePx: String(PRICE),
  prevDayPx: String(PRICE),
  dayNtlVlm: '1000000000',
  dayBaseVlm: '20000',
  funding: '0.0000125',
  openInterest: '30000',
}
const level = (px: number) => [{ px: String(px), sz: '100', n: 1 }]
const book = () => ({
  coin: 'BTC',
  time: Date.now(),
  levels: [level(PRICE - 1), level(PRICE + 1)],
})

function answer(
  asked: Record<string, any>,
  keyBelongsTo: string,
): Record<string, unknown> | Array<unknown> {
  const now = Date.now()
  switch (asked['type']) {
    case 'meta':
      return { universe }
    case 'metaAndAssetCtxs':
      return [{ universe }, [context]]
    case 'l2Book':
      return book()
    case 'candleSnapshot':
      return Array.from({ length: 100 }, (_, i) => ({
        t: now - (now % 900_000) - (99 - i) * 900_000,
        s: 'BTC',
        i: '15m',
        o: String(PRICE),
        h: String(PRICE + 50),
        l: String(PRICE - 50),
        c: String(PRICE),
        v: '10',
      }))
    case 'userRole':
      return { role: 'agent', data: { user: keyBelongsTo } }
    // One wallet for everything, as most accounts have it.
    case 'spotClearinghouseState':
      return {
        balances: [{ coin: 'USDC', total: '90000', hold: '0' }],
        tokenToAvailableAfterMaintenance: [[0, '90000']],
      }
    case 'clearinghouseState':
      return {
        marginSummary: { accountValue: '0' },
        withdrawable: '0',
        assetPositions: [],
      }
    case 'activeAssetData':
      return { leverage: { type: 'cross', value: 20 } }
    default:
      return []
  }
}

/** Lets everybody in, and keeps saying the price. */
function answerSocket(socket: WebSocketRoute) {
  const say = (channel: string, data: unknown) =>
    socket.send(JSON.stringify({ channel, data }))
  const ticks = setInterval(
    () => say('activeAssetCtx', { coin: 'BTC', ctx: context }),
    500,
  )
  socket.onClose(() => clearInterval(ticks))
  socket.onMessage((message) => {
    const asked = JSON.parse(String(message))
    if (asked.method === 'ping') return say('pong', undefined)
    say('subscriptionResponse', asked)
    if (asked.subscription?.type === 'l2') say('l2', { s: book() })
  })
}

/** Puts it on the other end of both networks. Hands back what was signed. */
export async function fakeHyperliquid(browser: BrowserContext) {
  const signed: Array<Signed> = []
  let keyBelongsTo: string = HYPERLIQUID.keys['Wallet address']
  const host = /^(https|wss):\/\/api\.hyperliquid(-testnet)?\.xyz/
  await browser.routeWebSocket(host, answerSocket)
  await browser.route(host, (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: cors })
    }
    const say = (json: unknown) => route.fulfill({ headers: cors, json })
    const url = new URL(request.url())
    const sent = request.postDataJSON()
    if (url.pathname === '/info') return say(answer(sent, keyBelongsTo))

    const { action } = sent
    signed.push({ paper: url.host.includes('testnet'), action })
    const statuses = (action.orders ?? []).map((_: unknown, i: number) =>
      i === 0 ? { resting: { oid: signed.length } } : 'waitingForFill',
    )
    return say({
      status: 'ok',
      response:
        action.type === 'order'
          ? { type: 'order', data: { statuses } }
          : { type: 'default' },
    })
  })
  return {
    signed,
    /** Everything of one kind: 'order', 'updateLeverage'. */
    of: (type: string) =>
      signed.filter(({ action }) => action['type'] === type),
    /** The key works, and trades for somebody else. */
    giveKeyTo: (address: string) => {
      keyBelongsTo = address
    },
  }
}
