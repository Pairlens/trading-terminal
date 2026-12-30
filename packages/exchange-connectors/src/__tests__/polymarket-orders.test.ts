// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Polymarket. Its messages are the ones of its manual
 * with the numbers of each case, its book is a recorded one, and the wallet is
 * the best known one there is. What we sign is held next to real orders in
 * `polymarket-wallet.test.ts`.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { addressOf, checksummed } from '../core/wallet'
import { polymarket } from '../exchanges/polymarket'
import {
  domainOf,
  numberOf,
  signOrder,
  walletsOf,
} from '../exchanges/polymarket-wallet'
import reads from './frames/polymarket-reads.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { SignedOrder } from '../exchanges/polymarket-wallet'
import type { AccountOrder, Balance, Order } from '../types'

const PRIVATE = `0x${'11'.repeat(32)}`
const SIGNER = addressOf(PRIVATE)
const [NEWEST, FIRST, SAFE, PROXY] = walletsOf(SIGNER)
const CREDENTIALS = {
  apiKey: '9180014b-33c8-9240-a14b-bdca11c0a465',
  secret: 'c2VjcmV0LV9zZWNyZXQ_c2VjcmV0LV9zZWNyZXQ_MDA=',
  passphrase: 'pass',
}
const [RAW_UP] = reads.up
const [UP_ID, DOWN_ID] = RAW_UP.positionIds
const UP = { outcome: UP_ID }
const [RAW_NOMINEE] = reads.nominee
const [YES_ID] = JSON.parse(RAW_NOMINEE.clobTokenIds) as Array<string>
const YES = { outcome: YES_ID }

let open: Exchange | null = null
afterEach(() => open?.close())

const no = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), { status })
const noProfile = no(404, 'profile not found')

function start({ wallet = NEWEST.address, privateKey = PRIVATE } = {}) {
  const net = new FakeNet()
    .answer('/public-profile', { proxyWallet: checksummed(wallet) })
    .answer('/auth/derive-api-key', CREDENTIALS)
    .answer(`clob_token_ids=${UP_ID}`, [...reads.up, ...reads.nominee])
    .answer(`clob_token_ids=${DOWN_ID}`, reads.up)
    .answer(`clob_token_ids=${YES_ID}`, reads.nominee)
    .answer(`/book?token_id=${UP_ID}`, reads.book)
    .answer(`/book?token_id=${YES_ID}`, reads.nomineeBook)
  const exchange = createExchange(polymarket, { network: net.network })
  open = exchange
  const account = exchange.connect({ key: { privateKey } })
  const sent = (path: string) =>
    net.sent.filter(({ url }) => new URL(url).pathname === path)
  /** The last order that left. */
  const left = () => JSON.parse(sent('/order').at(-1)?.body ?? 'null')
  return { net, exchange, account, sent, left }
}

const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
const limit = {
  id: ID,
  mode: 'live',
  market: UP,
  side: 'buy',
  type: 'limit',
  price: '0.63',
  size: { coins: '10' },
} as unknown as Order
const change = (more: Record<string, unknown>) =>
  ({ ...limit, ...more }) as unknown as Order
const atMarket = (more: Record<string, unknown>) => {
  const { price: _, ...rest } = limit as Order & { price: string }
  return { ...rest, type: 'market', ...more } as unknown as Order
}

const live = { success: true, errorMsg: '', orderID: '0xa', status: 'live' }

describe('the account that belongs to a wallet', () => {
  it('is the one its profile names', async () => {
    const { net, account, sent } = start({ wallet: SAFE.address })
    net.answer('/balance-allowance', { balance: '12500000', allowances: {} })
    expect(await account.balances()).toEqual([
      { currency: 'USDC', total: '12.5', available: '12.5' },
    ])
    const [{ url }] = sent('/balance-allowance')
    expect(new URL(url).searchParams.get('signature_type')).toBe('2')
    expect(net.sent.some(({ method }) => method === 'POST')).toBe(false)
  })

  it('is looked for on the chain when there is no profile', async () => {
    const { net, account, sent } = start()
    net
      .answer('/public-profile', noProfile)
      .answer(`address=${FIRST.address}`, { deployed: true })
      .answer('/deployed', { deployed: false })
      .answer('/balance-allowance', { balance: '0' })
    await account.balances()
    expect(
      sent('/deployed').map(({ url }) => [
        ...new URL(url).searchParams.values(),
      ]),
    ).toEqual([
      [NEWEST.address, 'WALLET'],
      [FIRST.address, 'WALLET'],
      [SAFE.address, 'SAFE'],
      [PROXY.address, 'SAFE'],
    ])
    const [{ url }] = sent('/balance-allowance')
    expect(new URL(url).searchParams.get('signature_type')).toBe('3')
  })

  it('may not be there, and then nothing is made for it', async () => {
    const { net, account, sent } = start()
    net
      .answer('/public-profile', noProfile)
      .answer('/deployed', { deployed: false })
    await expect(account.balances()).rejects.toMatchObject({
      kind: 'key',
      message: expect.stringContaining('Sign in at polymarket.com'),
    })
    expect(sent('/auth/derive-api-key')).toEqual([])
    expect(sent('/auth/api-key')).toEqual([])
  })

  it('may be one that others made', async () => {
    const { account } = start({ wallet: `0x${'ab'.repeat(20)}` })
    await expect(account.balances()).rejects.toThrow('cannot be used from here')
  })

  it('gets a first key when it has none', async () => {
    const { net, account, sent } = start()
    net
      .answer('/auth/derive-api-key', no(400, 'Could not derive api key!'))
      .answer('/auth/api-key', CREDENTIALS)
      .answer('/balance-allowance', { balance: '1' })
    expect(await account.balances()).toMatchObject([{ total: '0.000001' }])
    const [asked] = sent('/auth/api-key')
    expect(asked.method).toBe('POST')
    expect(asked.headers).toMatchObject({
      POLY_ADDRESS: checksummed(SIGNER),
      POLY_NONCE: '0',
    })
    await account.balances()
    expect(sent('/auth/api-key')).toHaveLength(1)
  })

  it('needs a private key', () => {
    expect(() => start({ privateKey: '0x1234' })).toThrow('private key')
  })
})

describe('a request', () => {
  it('is signed with the second key, without its question mark', async () => {
    const { net, account, sent } = start()
    net.answer('/balance-allowance', { balance: '0' })
    await account.balances()
    const [{ headers }] = sent('/balance-allowance')
    const { secret } = CREDENTIALS
    expect(headers.POLY_SIGNATURE).toBe(
      createHmac('sha256', Buffer.from(secret, 'base64url'))
        .update(`${headers.POLY_TIMESTAMP}GET/balance-allowance`)
        .digest('base64')
        .replaceAll('+', '-')
        .replaceAll('/', '_'),
    )
    expect(headers).toMatchObject({
      POLY_ADDRESS: checksummed(SIGNER),
      POLY_API_KEY: CREDENTIALS.apiKey,
      POLY_PASSPHRASE: CREDENTIALS.passphrase,
    })
  })

  it('is signed with what it says, when it says something', async () => {
    const { net, account, sent } = start()
    net.answer('/order', live)
    await account.placeOrder(limit)
    const [{ headers, body }] = sent('/order')
    expect(headers.POLY_SIGNATURE).toBe(
      createHmac('sha256', Buffer.from(CREDENTIALS.secret, 'base64url'))
        .update(`${headers.POLY_TIMESTAMP}POST/order${body}`)
        .digest('base64')
        .replaceAll('+', '-')
        .replaceAll('/', '_'),
    )
  })
})

describe('an order', () => {
  /** What was signed, read back from what left. */
  const signedIn = (left: any): SignedOrder => ({
    salt: BigInt(left.order.salt),
    maker: left.order.maker,
    signer: left.order.signer,
    token: left.order.tokenId,
    makerAmount: BigInt(left.order.makerAmount),
    takerAmount: BigInt(left.order.takerAmount),
    side: left.order.side.toLowerCase(),
    kind: left.order.signatureType,
    at: Number(left.order.timestamp),
  })

  it('says all there is to say, and signs that', async () => {
    const { net, account, left } = start()
    net.answer('/order', live)
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: '0xa',
      filled: null,
    })
    expect(left()).toEqual({
      deferExec: false,
      order: {
        builder: `0x${'0'.repeat(64)}`,
        expiration: '0',
        maker: checksummed(NEWEST.address),
        makerAmount: '6300000',
        metadata: `0x${'0'.repeat(64)}`,
        salt: expect.any(Number),
        side: 'BUY',
        signature: expect.any(String),
        signatureType: 3,
        signer: checksummed(NEWEST.address),
        takerAmount: '10000000',
        timestamp: expect.stringMatching(/^\d{13}$/),
        tokenId: UP_ID,
      },
      orderType: 'GTC',
      owner: CREDENTIALS.apiKey,
    })
    const domain = domainOf({ own: { isNewer: true } })
    expect(left().order.signature).toBe(
      signOrder(signedIn(left()), domain, PRIVATE),
    )
  })

  it('is signed by the wallet for the older kinds of account', async () => {
    const { net, account, left } = start({ wallet: PROXY.address })
    net.answer('/order', live)
    await account.placeOrder(
      change({ market: YES, side: 'sell', price: '0.008' }),
    )
    expect(left().order).toMatchObject({
      maker: checksummed(PROXY.address),
      signer: checksummed(SIGNER),
      signatureType: 1,
      side: 'SELL',
      makerAmount: '10000000',
      takerAmount: '80000',
    })
    // A question that is one of many has a contract of its own.
    const domain = domainOf({ own: { isNewer: false, oneWinner: true } })
    expect(left().order.signature).toBe(
      signOrder(signedIn(left()), domain, PRIVATE),
    )
  })

  it('may be one that only waits', async () => {
    const { net, account, left } = start()
    net.answer('/order', live)
    await account.placeOrder(change({ postOnly: true }))
    expect(left()).toMatchObject({ orderType: 'GTC', postOnly: true })
  })

  it('is not sent with a price or a size that it has no step for', async () => {
    const { account, left } = start()
    for (const wrong of [
      { price: '0.635' },
      { price: '1' },
      { size: { coins: '10.123' } },
    ]) {
      expect(await account.placeOrder(change(wrong))).toMatchObject({
        state: 'refused',
      })
    }
    expect(left()).toBeNull()
  })

  it('takes no trigger', async () => {
    const { account } = start()
    const trigger = { price: '0.5', kind: 'stop' }
    expect(
      await account.placeOrder(atMarket({ side: 'sell', trigger })),
    ).toMatchObject({ state: 'refused' })
  })
})

describe('an order at market', () => {
  it('buys so many for what they cost in the book', async () => {
    const { net, account, left } = start()
    net.answer('/order', live)
    // 208 at 0.67 and 92 at 0.68, and nothing further than 0.05 from the best.
    await account.placeOrder(atMarket({ size: { coins: '300' } }))
    expect(left()).toMatchObject({
      orderType: 'FAK',
      order: {
        side: 'BUY',
        makerAmount: '201920000',
        takerAmount: '280444400',
      },
    })
  })

  it('spends an amount of money', async () => {
    const { net, account, left } = start()
    net.answer('/order', live)
    await account.placeOrder(atMarket({ size: { money: '20.25' } }))
    expect(left().order).toMatchObject({
      makerAmount: '20250000',
      takerAmount: '28125000',
    })
  })

  it('wants at least as many as Polymarket asks for', async () => {
    const { net, account, left } = start()
    net.answer('/order', live)
    // At 0.72 this would be 4.86 of them, and it takes no order for less than 5.
    await account.placeOrder(atMarket({ size: { money: '3.5' } }))
    expect(left().order).toMatchObject({
      makerAmount: '3500000',
      takerAmount: '5000000',
    })
  })

  it('says so when the money is not enough for that', async () => {
    const { account, left } = start()
    expect(
      await account.placeOrder(atMarket({ size: { money: '3.3' } })),
    ).toMatchObject({
      state: 'refused',
      error: {
        message:
          'Polymarket takes no order for less than 5 shares, and this one would get 4.92',
      },
    })
    expect(left()).toBeNull()
  })

  it('counts money in cents', async () => {
    const { account, left } = start()
    expect(
      await account.placeOrder(atMarket({ size: { money: '20.255' } })),
    ).toMatchObject({ state: 'refused' })
    expect(left()).toBeNull()
  })

  it('sells for the worst price it may get', async () => {
    const { net, account, left } = start()
    net.answer('/order', live)
    await account.placeOrder(atMarket({ side: 'sell', size: { coins: '100' } }))
    expect(left().order).toMatchObject({
      side: 'SELL',
      makerAmount: '100000000',
      takerAmount: '61000000',
    })
  })
})

describe('what became of an order', () => {
  const matched = (makingAmount: string, takingAmount: string) => ({
    ...live,
    status: 'matched',
    makingAmount,
    takingAmount,
  })

  it('is told at once when it traded', async () => {
    const { net, account } = start()
    net.answer('/order', matched('201.5', '300'))
    const order = atMarket({ size: { coins: '300' } })
    expect(await account.placeOrder(order)).toMatchObject({
      state: 'accepted',
      filled: '300',
      averagePrice: '0.671666',
    })
  })

  it('reads the same in millionths, as its manual has it', async () => {
    const { net, account } = start()
    net.answer('/order', matched('300000000', '198000000'))
    expect(
      await account.placeOrder(
        atMarket({ side: 'sell', size: { coins: '300' } }),
      ),
    ).toMatchObject({ filled: '300', averagePrice: '0.66' })
  })

  it('may be a no with a status that says yes', async () => {
    const { net, account } = start()
    net.answer('/order', {
      success: true,
      orderID: '',
      status: '',
      errorMsg:
        'not enough balance / allowance: the balance is not enough -> balance: 0',
    })
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'refused',
      error: { said: expect.stringContaining('has not enough') },
    })
  })

  /** What its number is, worked out from what left. */
  const numberIn = (left: any) =>
    numberOf(
      {
        salt: BigInt(left.order.salt),
        maker: left.order.maker,
        signer: left.order.signer,
        token: left.order.tokenId,
        makerAmount: BigInt(left.order.makerAmount),
        takerAmount: BigInt(left.order.takerAmount),
        side: 'buy',
        kind: left.order.signatureType,
        at: Number(left.order.timestamp),
      },
      domainOf({ own: { isNewer: true } }),
    )

  const raw = {
    id: '0xa',
    status: 'LIVE',
    asset_id: UP_ID,
    market: RAW_UP.conditionId,
    side: 'BUY',
    original_size: '10',
    size_matched: '0',
    price: '0.63',
    order_type: 'GTC',
    created_at: 1_798_627_000,
  }

  it('is looked for by its number when the answer got lost', async () => {
    const { net, account, sent, left } = start()
    net
      .answer('POST https://clob.polymarket.com/order', no(502, 'bad gateway'))
      .answer('/data/order/', raw)
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: '0xa',
    })
    const [{ url }] = net.sent.filter((one) => one.url.includes('/data/order/'))
    expect(url).toEndWith(`/data/order/${numberIn(left())}`)
    expect(sent('/order')).toHaveLength(1)
  })

  it('is not known when it is not found either', async () => {
    const { net, account } = start()
    net
      .answer('POST https://clob.polymarket.com/order', no(502, 'bad gateway'))
      .answer('/data/order/', no(404, 'order not found'))
    expect(await account.placeOrder(limit)).toMatchObject({ state: 'unknown' })
  }, 20_000)

  it('can be taken back', async () => {
    const { net, account, sent } = start()
    net.answer('/order', { canceled: ['0xa'], not_canceled: {} })
    expect(await account.cancelOrder(UP, '0xa')).toMatchObject({
      state: 'cancelled',
    })
    const [{ method, body }] = sent('/order')
    expect([method, body]).toEqual(['DELETE', '{"orderID":"0xa"}'])
  })

  const trade = {
    id: 't-1',
    taker_order_id: '0xa',
    market: RAW_UP.conditionId,
    asset_id: UP_ID,
    side: 'BUY',
    size: '6',
    price: '0.63',
    status: 'TRADE_STATUS_CONFIRMED',
    match_time: '1798627010',
    trader_side: 'TAKER',
    maker_orders: [
      // Somebody who sells the same, and somebody who buys the other answer.
      {
        order_id: '0xb',
        owner: 'b',
        maker_address: '0xb',
        matched_amount: '4',
        price: '0.6',
        asset_id: UP_ID,
      },
      {
        order_id: '0xc',
        owner: 'c',
        maker_address: '0xc',
        matched_amount: '2',
        price: '0.37',
        asset_id: DOWN_ID,
      },
    ],
  }

  it('has the price of its trades', async () => {
    const { net, account } = start()
    net
      .answer('/data/order/', { ...raw, size_matched: '6' })
      .answer('/data/trades', { data: [trade], next_cursor: 'LTE=' })
    expect(await account.order(UP, { id: '0xa' })).toMatchObject({
      id: '0xa',
      state: 'open',
      type: 'limit',
      price: '0.63',
      size: '10',
      filled: '6',
      // Four at 0.6 and two at 0.63.
      averagePrice: '0.61',
      createdAt: 1_798_627_000_000,
    })
    const [{ url }] = net.sent.filter((one) => one.url.includes('/data/trades'))
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      maker_address: checksummed(NEWEST.address),
      market: RAW_UP.conditionId,
      after: '1798626999',
    })
  })

  it('is over with a part when it does not wait for the rest', async () => {
    const { net, account } = start()
    net
      .answer('/data/order/', {
        ...raw,
        order_type: 'FAK',
        status: 'MATCHED',
        size_matched: '6',
      })
      .answer('/data/trades', { data: [trade], next_cursor: 'LTE=' })
    expect(await account.order(UP, { id: '0xa' })).toMatchObject({
      type: 'market',
      price: null,
      state: 'cancelled',
      filled: '6',
    })
  })

  it('has every page of what is open', async () => {
    const { net, account } = start()
    net
      .answer('next_cursor=Mg', {
        data: [{ ...raw, id: '0xz' }],
        next_cursor: 'LTE=',
      })
      .answer('/data/orders', { data: [raw], next_cursor: 'Mg' })
    const all = await account.openOrders()
    expect(all.map(({ id }) => id).sort()).toEqual(['0xa', '0xz'])
  })

  it('is found through its trades when it is over', async () => {
    const { net, account } = start()
    const ours = {
      ...trade,
      id: 't-2',
      trader_side: 'MAKER',
      taker_order_id: '0xq',
      side: 'SELL',
      maker_orders: [
        {
          ...trade.maker_orders[0],
          order_id: '0xd',
          owner: CREDENTIALS.apiKey,
          matched_amount: '10',
          price: '0.63',
        },
        { ...trade.maker_orders[0], order_id: '0xe' },
      ],
    }
    net
      .answer('/data/trades', { data: [trade, ours], next_cursor: 'LTE=' })
      .answer('/data/order/0xa', { ...raw, size_matched: '6' })
      .answer('/data/order/0xd', {
        ...raw,
        id: '0xd',
        status: 'MATCHED',
        size_matched: '10',
      })
    // The first one still waits for its last four.
    expect(await account.pastOrders()).toMatchObject([
      { id: '0xd', state: 'filled', averagePrice: '0.63', side: 'buy' },
    ])
  })
})

describe('what an account has', () => {
  it('has positions, and what they are worth', async () => {
    const { net, account } = start()
    const row = {
      token_id: UP_ID,
      current_size: 395.65,
      avg_price: 0.82,
      entry_cost_usdc: 324.443,
      current_price: 0.825,
      current_value: 326.4112,
      unrealized_pnl: 1.9682,
    }
    net
      .answer('cursor=next', {
        data: [{ ...row, token_id: YES_ID }],
        pagination: { next_cursor: null },
      })
      .answer('/v2/positions', {
        data: [row, { ...row, token_id: DOWN_ID, current_size: 0 }],
        pagination: { next_cursor: 'next' },
      })
    const all = await account.positions()
    expect(all.map(({ market }) => market.id)).toEqual([UP_ID, YES_ID])
    expect(all[0]).toMatchObject({
      side: 'long',
      size: 395.65,
      entry: 0.82,
      mark: 0.825,
      worth: 326.4112,
      profit: 1.9682,
      margin: 324.443,
    })
    const [{ url }] = net.sent.filter((one) => one.url.includes('/positions'))
    expect(new URL(url).searchParams.get('user')).toBe(NEWEST.address)
  })
})

describe('what Polymarket tells of an account', () => {
  const told = {
    event_type: 'order',
    id: '0xa',
    owner: CREDENTIALS.apiKey,
    market: RAW_UP.conditionId,
    asset_id: UP_ID,
    side: 'BUY',
    original_size: '10',
    size_matched: '0',
    price: '0.63',
    type: 'PLACEMENT',
    created_at: '1798627000',
    order_type: 'GTC',
    status: 'LIVE',
    timestamp: '1798627000123',
  }

  async function listen() {
    const { net, account } = start()
    net
      .answer('/data/orders', { data: [], next_cursor: 'LTE=' })
      .answer('/data/trades', { data: [], next_cursor: 'LTE=' })
      .answer('/balance-allowance', { balance: '5000000' })
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      (state) => states.push(state.is),
    )
    await until(() => net.sockets.length === 1 && net.socket.sent.length > 1)
    return { net, account, heard, states, socket: net.socket }
  }

  it('is told to whoever shows the second key, and not the first', async () => {
    const { socket, states } = await listen()
    expect(socket.url).toEndWith('/ws/user')
    expect(socket.sent).toEqual([
      JSON.stringify({ auth: CREDENTIALS, type: 'user' }),
      'PING',
    ])
    expect(states).not.toContain('live')
    socket.says('PONG')
    await until(() => states.includes('live'))
  })

  it('follows an order from its first word to its last', async () => {
    const { socket, heard, states } = await listen()
    socket.says('PONG')
    await until(() => states.includes('live'))
    socket.says(told)
    await until(() => heard.length === 1)
    expect(heard[0]).toMatchObject({ id: '0xa', state: 'open', filled: '0' })
    const trade = {
      event_type: 'trade',
      id: 't-1',
      taker_order_id: '0xq',
      asset_id: UP_ID,
      market: RAW_UP.conditionId,
      side: 'SELL',
      size: '4',
      price: '0.63',
      match_time: '1798627010',
      status: 'MATCHED',
      trader_side: 'MAKER',
      maker_orders: [
        {
          order_id: '0xa',
          owner: CREDENTIALS.apiKey,
          maker_address: NEWEST.address,
          matched_amount: '4',
          price: '0.62',
          asset_id: UP_ID,
        },
      ],
    }
    socket.says(trade)
    socket.says({ ...told, type: 'UPDATE', size_matched: '4' })
    // The chain takes it a moment later, which is no other trade.
    socket.says({ ...trade, status: 'MINED' })
    socket.says({
      ...told,
      type: 'CANCELLATION',
      status: 'MATCHED',
      size_matched: '4',
    })
    await until(() => heard.at(-1)?.state === 'cancelled')
    expect(heard.at(-1)).toMatchObject({ filled: '4', averagePrice: '0.62' })
  })

  it('knows an order at market that got only a part', async () => {
    const { socket, heard } = await listen()
    socket.says('PONG')
    socket.says({
      ...told,
      order_type: 'FAK',
      status: 'MATCHED',
      size_matched: '4',
    })
    await until(() => heard.length > 0)
    expect(heard[0]).toMatchObject({ type: 'market', state: 'cancelled' })
  })

  it('asks what the money is after something happened', async () => {
    const { net, account, socket } = await listen()
    socket.says('PONG')
    const money: Array<Array<Balance>> = []
    account.watchBalances((all) => money.push(all))
    await until(() => money.length > 0)
    net.answer('/balance-allowance', { balance: '1000000' })
    socket.says({ ...told, status: 'MATCHED', size_matched: '10' })
    await until(() => money.length > 1)
    expect(money.at(-1)).toMatchObject([{ total: '1' }])
  })
})
