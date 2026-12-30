// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Polymarket.
 *
 * What is not obvious about it:
 * - A key is the private key of a wallet, and signs two things: once a message
 *   that gets us a second key for everything we ask, and then every order.
 * - The account is another address than the wallet's. See `polymarket-wallet`.
 * - It keeps no id of ours. The number of an order is the hash of what we
 *   signed, so we know it before the order leaves.
 * - A purchase at market is for an amount of money and never for a number of
 *   shares. So the core walks the book first, and what it comes to is what the
 *   order says.
 * - What an order filled at stands on the trades, not on the order.
 * - A trade may be with somebody who bought the other answer. It tells what
 *   that person paid, and one of each always costs 1.
 */

import {
  compare,
  decimal,
  divide,
  minus,
  multiply,
  toStep,
  writeDecimal,
} from '../core/decimal'
import { base64, fromBase64, hmacSha256 } from '../core/hmac'
import { UnclearOrder } from '../core/order'
import { sumOf } from '../core/order-keeper'
import { addressOf, checksummed } from '../core/wallet'
import { CLOB, DATA, GAMMA, USDC } from './polymarket-shared'
import {
  DEPOSIT,
  PLAIN,
  domainOf,
  helloHeaders,
  millionths,
  numberOf,
  saltOf,
  signOrder,
  walletsOf,
} from './polymarket-wallet'
import type { Decimal } from '../core/decimal'
import type {
  AccountFile,
  Ask,
  Asks,
  Fill,
  Line,
  News,
  OrderNews,
  OrderOut,
  Placed,
  PositionNews,
  Questions,
  Signature,
  SocketRule,
} from '../format'
import type { Balance, Key, OrderState, Side } from '../types'
import type { SignedOrder, Wallet } from './polymarket-wallet'

// Keys

/**
 * Of a key only `privateKey` is somebody's own, and `signer` is its address.
 * The rest is asked for once: `wallet` is the account, of the kind `kind`, and
 * `apiKey`, `secret` and `passphrase` sign what is no order.
 */
const PRIVATE_KEY = /^(0x)?[0-9a-f]{64}$/i

type Credentials = { apiKey: string; secret: string; passphrase: string }

const HELLO = '/auth/'

function sign(ask: Ask<unknown>, key: Key, at: number): Signature {
  const { method = 'GET', to, body, headers } = ask
  const own = to.startsWith(HELLO)
    ? helloHeaders(key.privateKey, at)
    : signed(`${method}${to.split('?')[0]}${body ?? ''}`, key, at)
  return { to: CLOB + to, body, headers: { ...headers, ...own } }
}

function signed(words: string, key: Key, at: number): Record<string, string> {
  const ts = String(Math.floor(at / 1_000))
  // It hands the secret out in the spelling for addresses, and wants that back.
  const secret = fromBase64(
    key.secret.replaceAll('-', '+').replaceAll('_', '/'),
  )
  return {
    POLY_ADDRESS: checksummed(key.signer),
    POLY_SIGNATURE: base64(hmacSha256(secret, ts + words))
      .replaceAll('+', '-')
      .replaceAll('/', '_'),
    POLY_TIMESTAMP: ts,
    POLY_API_KEY: key.apiKey,
    POLY_PASSPHRASE: key.passphrase,
  }
}

const readCredentials = (answer: Credentials): Key => {
  const { apiKey, secret, passphrase } = answer
  if (!apiKey || !secret || !passphrase) throw new Error('No key in there')
  return { apiKey, secret, passphrase }
}

/** The key we have there already, or a first one. The same wallet gets the same. */
const credentials = (): Ask<Key> => ({
  to: '/auth/derive-api-key',
  weight: 100,
  signed: true,
  orElse: (said) =>
    /could not derive/i.test(said)
      ? {
          to: '/auth/api-key',
          method: 'POST',
          weight: 100,
          signed: true,
          read: readCredentials,
        }
      : null,
  read: readCredentials,
})

const known = ({ address, kind }: Wallet): Key => ({
  wallet: address,
  kind: String(kind),
})

/** Which account a wallet trades for, by what its public profile says. */
function profile({ privateKey }: Key): Ask<Key | string> {
  const signer = addressOf(privateKey)
  return {
    to: `${GAMMA}/public-profile?${new URLSearchParams({ address: signer })}`,
    weight: 5,
    // Not everybody who has an account has a profile.
    orElse: () => ({ answer: { signer } }),
    read: ({ proxyWallet }: { proxyWallet?: string }) => {
      if (!proxyWallet) return { signer }
      const address = proxyWallet.toLowerCase()
      const found = walletsOf(signer).find((each) => each.address === address)
      return found
        ? { signer, ...known(found) }
        : 'The account that belongs to this wallet is of a kind that cannot be used from here. Polymarket makes one that can for every wallet that signs in at polymarket.com'
    },
  }
}

const RELAYER = 'https://relayer-v2.polymarket.com'

/** The same, by which of the places where it can be has an account. */
function onTheChain({ signer, wallet }: Key): Asks<Key | string> | null {
  if (wallet) return null
  const all = walletsOf(signer).filter(({ kind }) => kind !== PLAIN)
  return {
    asks: all.map(({ address, kind }) => ({
      to: `${RELAYER}/deployed?${new URLSearchParams({
        address,
        type: kind === DEPOSIT ? 'WALLET' : 'SAFE',
      })}`,
      weight: 20,
      read: ({ deployed }: { deployed: boolean }) => deployed,
    })),
    read: (answers: Array<boolean>) => {
      const found = all.find((_, index) => answers[index])
      return found
        ? known(found)
        : 'Polymarket has no account for this wallet yet. Sign in at polymarket.com with it once and put some money in, and it works here too'
    },
  }
}

// Orders

/** Its two kinds that take what is there right now, all of it or a part. */
const AT_MARKET = new Set(['FAK', 'FOK'])

type RawOrder = {
  id: string
  asset_id: string
  market: string
  side: 'BUY' | 'SELL'
  status: string
  original_size: string
  size_matched: string
  price: string
  order_type: string
  created_at: string | number
}

type RawMaker = {
  order_id: string
  owner: string
  maker_address: string
  matched_amount: string
  price: string
  asset_id: string
  side?: 'BUY' | 'SELL'
}
type RawTrade = {
  id: string
  taker_order_id: string
  asset_id: string
  side: 'BUY' | 'SELL'
  size: string
  price: string
  status: string
  match_time: string
  maker_orders?: Array<RawMaker> | null
  trader_side?: 'TAKER' | 'MAKER'
}

/** Some of its times are in seconds and some in milliseconds. */
const moment = (raw: string | number): number => {
  const ts = Number(raw) || 0
  return ts > 1e11 ? ts : ts * 1_000
}

const sideOf = (raw: string): Side => (raw === 'SELL' ? 'sell' : 'buy')

const isAll = ({ size_matched: has, original_size: wants }: RawOrder) =>
  compare(decimal(has), decimal(wants)) >= 0

/** Of an order it keeps. What is not all there any more was cancelled. */
function stateOf(raw: RawOrder): OrderState {
  if (isAll(raw)) return 'filled'
  return /LIVE|DELAYED/.test(raw.status) ? 'open' : 'cancelled'
}

function order(
  raw: RawOrder,
  state: OrderState,
  updatedAt: number | null,
  fills: Array<Fill> = [],
): OrderNews {
  const sum = sumOf(fills.filter(({ orderId }) => orderId === raw.id))
  const isMarket = AT_MARKET.has(raw.order_type)
  const createdAt = moment(raw.created_at)
  const filled = writeDecimal(decimal(raw.size_matched))
  return {
    id: raw.id,
    ownId: null,
    marketId: raw.asset_id,
    side: sideOf(raw.side),
    type: isMarket ? 'market' : 'limit',
    price: isMarket ? null : writeDecimal(decimal(raw.price)),
    // At a better price than its worst one the same money buys more of them.
    size:
      isMarket && isAll(raw)
        ? filled
        : writeDecimal(decimal(raw.original_size)),
    filled,
    ...(sum ? { averagePrice: sum.averagePrice } : {}),
    state,
    createdAt,
    updatedAt: updatedAt ?? createdAt,
  }
}

const ONE = decimal(1)

/** What our orders got in a trade. `isOurs` says which of its sides is ours. */
function fillsIn(
  raw: RawTrade,
  isOurs: (maker: RawMaker) => boolean,
): Array<Fill> {
  if (/FAILED/.test(raw.status)) return []
  const makers = raw.maker_orders ?? []
  const about = { ownId: null, fee: null, ts: moment(raw.match_time) }
  if (raw.trader_side === 'MAKER') {
    return makers.filter(isOurs).map((maker) => ({
      ...about,
      id: `${raw.id}:${maker.order_id}`,
      orderId: maker.order_id,
      marketId: maker.asset_id,
      side: maker.side
        ? sideOf(maker.side)
        : // Who bought the other answer did the same as we did.
          sideOf(raw.side) === 'buy' && maker.asset_id === raw.asset_id
          ? 'sell'
          : 'buy',
      price: maker.price,
      size: maker.matched_amount,
    }))
  }
  const ours = {
    ...about,
    orderId: raw.taker_order_id,
    marketId: raw.asset_id,
    side: sideOf(raw.side),
  }
  if (makers.length === 0) {
    return [{ ...ours, id: raw.id, price: raw.price, size: raw.size }]
  }
  return makers.map((maker) => ({
    ...ours,
    id: `${raw.id}:${maker.order_id}`,
    price:
      maker.asset_id === raw.asset_id
        ? maker.price
        : writeDecimal(minus(ONE, decimal(maker.price))),
    size: maker.matched_amount,
  }))
}

const isMaker =
  ({ apiKey, wallet }: Key) =>
  (maker: RawMaker): boolean =>
    maker.owner === apiKey || maker.maker_address.toLowerCase() === wallet

const CENT = decimal('0.01')

/** What an order gives and what it wants for that, in millionths. */
function amounts(out: OrderOut): { gives: bigint; wants: bigint } {
  const { side, type, size } = out
  const price = decimal(out.price ?? '')
  if (type === 'market' && side === 'buy') return spends(out, price)
  const shares = millionths(size)
  const money = millionths(writeDecimal(multiply(price, decimal(size))))
  return side === 'buy'
    ? { gives: money, wants: shares }
    : { gives: shares, wants: money }
}

function spends(
  { market, size, isMoney, worth, gets }: OrderOut,
  worst: Decimal,
): { gives: bigint; wants: bigint } {
  if (isMoney && compare(toStep(decimal(size), CENT, 'down'), decimal(size))) {
    throw new UnclearOrder(
      `Polymarket counts money in cents, and ${size} is no amount of them`,
    )
  }
  const least = decimal(market.size.min ?? '0')
  if (compare(decimal(gets ?? '0'), least) < 0) {
    throw new UnclearOrder(
      `Polymarket takes no order for less than ${writeDecimal(least)} shares, and this one would get ${writeDecimal(toStep(decimal(gets ?? '0'), CENT, 'down'))}`,
    )
  }
  const step = decimal(market.price.step ?? CENT_STEP)
  const places = 2 + step.places
  const money = toStep(decimal(worth ?? '0'), CENT, 'down')
  let shares = divide(money, worst, places)
  // It counts what an order wants and not what it gets, so one that is small
  // may have to want them at a slightly better price.
  if (compare(shares, least) < 0) {
    const better = toStep(divide(money, least), step, 'down')
    if (compare(better, step) >= 0) shares = divide(money, better, places)
  }
  return {
    gives: millionths(writeDecimal(money)),
    wants: millionths(writeDecimal(shares)),
  }
}
const CENT_STEP = '0.01'

/** What we sign. The same order always gives the same one. */
function toSign(out: OrderOut, key: Key): SignedOrder {
  const { gives, wants } = amounts(out)
  const kind = Number(key.kind)
  return {
    salt: saltOf(`${out.id} ${out.at}`),
    maker: key.wallet,
    // An account of the newest kind signs for itself, and we for the account.
    signer: kind === DEPOSIT ? key.wallet : key.signer,
    token: out.market.id,
    makerAmount: gives,
    takerAmount: wants,
    side: out.side,
    kind,
    at: out.at,
  }
}

const NOTHING = `0x${'0'.repeat(64)}`

function describe(out: OrderOut, key: Key): string {
  const order = toSign(out, key)
  return JSON.stringify({
    deferExec: false,
    order: {
      builder: NOTHING,
      expiration: '0',
      maker: checksummed(order.maker),
      makerAmount: String(order.makerAmount),
      metadata: NOTHING,
      salt: Number(order.salt),
      side: order.side.toUpperCase(),
      signature: signOrder(order, domainOf(out.market), key.privateKey),
      signatureType: order.kind,
      signer: checksummed(order.signer),
      takerAmount: String(order.takerAmount),
      timestamp: String(order.at),
      tokenId: order.token,
    },
    orderType: out.type === 'market' ? 'FAK' : 'GTC',
    owner: key.apiKey,
    ...(out.postOnly ? { postOnly: true } : {}),
  })
}

type RawPlaced = {
  orderID: string
  status: string
  makingAmount?: string
  takingAmount?: string
}

/**
 * What it traded right away. Its manual writes these amounts in millionths and
 * it sends them as they are, so the price is certain and the size is looked at.
 */
function placed(raw: RawPlaced, out: OrderOut, offered: bigint): Placed {
  if (!raw.orderID) throw new Error('An order without a number')
  const { orderID: id, status, makingAmount, takingAmount } = raw
  if (status !== 'matched' || !Number(makingAmount) || !Number(takingAmount)) {
    return { id }
  }
  const [gave, got] = [decimal(makingAmount ?? ''), decimal(takingAmount ?? '')]
  const [money, shares] = out.side === 'buy' ? [gave, got] : [got, gave]
  const most = { digits: offered, places: 6 }
  const isMillionths = compare(gave, most) > 0
  return {
    id,
    filled: writeDecimal(
      isMillionths ? { ...shares, places: shares.places + 6 } : shares,
    ),
    averagePrice: writeDecimal(divide(money, shares, 6)),
  }
}

// Requests

const own = <T>(
  path: string,
  about: Record<string, string>,
  read: (answer: any) => T,
): Ask<T> => {
  const query = new URLSearchParams(about).toString()
  return {
    to: query ? `${path}?${query}` : path,
    weight: 2,
    signed: true,
    read,
  }
}

/** How it says that there is no page after this one. */
const LAST = new Set(['', 'LTE='])

/** A list that comes in pages, all of it. */
const pages = <T>(
  path: string,
  about: Record<string, string>,
  read: (all: Array<T>) => Array<T> = (all) => all,
): Ask<Array<T>> => ({
  ...own(path, about, (answers: Array<{ data: Array<T> | null }>) =>
    read(answers.flatMap(({ data }) => data ?? [])),
  ),
  next: ({ next_cursor: cursor = '' }: { next_cursor?: string }) =>
    LAST.has(cursor)
      ? null
      : own(path, { ...about, next_cursor: cursor }, () => {}).to,
})

const trades = (
  { wallet }: Key,
  about: Record<string, string>,
): Record<string, string> => ({ maker_address: checksummed(wallet), ...about })

const hasFilled = (raw: RawOrder): boolean => Number(raw.size_matched) > 0

/** The trades of these orders, asked for one question at a time. */
function tradesOf(all: Array<RawOrder>, key: Key): Array<Ask<Array<RawTrade>>> {
  const since = new Map<string, number>()
  for (const raw of all.filter(hasFilled)) {
    const at = Math.floor(moment(raw.created_at) / 1_000) - 1
    since.set(raw.market, Math.min(since.get(raw.market) ?? at, at))
  }
  return [...since].map(([market, after]) =>
    pages('/data/trades', trades(key, { market, after: String(after) })),
  )
}

/** Orders, and what they filled at where they did. */
const withTrades = <T>(
  ask: Ask<Array<RawOrder>>,
  key: Key,
  pick: (all: Array<OrderNews>) => T,
): Questions<T> => ({
  asks: [ask],
  more: ([all]: [Array<RawOrder>]) => tradesOf(all, key),
  read: ([all, ...told]: [Array<RawOrder>, ...Array<Array<RawTrade>>]) => {
    const fills = told.flat().flatMap((raw) => fillsIn(raw, isMaker(key)))
    return pick(all.map((raw) => order(raw, stateOf(raw), null, fills)))
  },
})

const oneOrder = (id: string): Ask<Array<RawOrder>> =>
  own(`/data/order/${encodeURIComponent(id)}`, {}, (answer: RawOrder | null) =>
    answer?.id ? [answer] : [],
  )

/** As many of the orders that are over as somebody wants to see. */
const MOST_PAST = 20

/**
 * It has no list of what is over, only of our trades. So each order those name
 * is asked for, and one that was cancelled before it got anything is missing.
 */
const pastOrders = (key: Key): Questions<Array<OrderNews>> => ({
  asks: [
    own(
      '/data/trades',
      trades(key, {}),
      ({ data }: { data: Array<RawTrade> | null }) => data ?? [],
    ),
  ],
  more: ([all]: [Array<RawTrade>]) => {
    const fills = all.flatMap((raw) => fillsIn(raw, isMaker(key)))
    const ids = new Set(
      fills.sort((a, b) => b.ts - a.ts).map(({ orderId }) => orderId),
    )
    return [...ids].slice(0, MOST_PAST).map((id) => ({
      ...oneOrder(id),
      orElse: () => ({ answer: null }),
    }))
  },
  read: ([all, ...found]: [Array<RawTrade>, ...Array<Array<RawOrder>>]) => {
    const fills = all.flatMap((raw) => fillsIn(raw, isMaker(key)))
    return found
      .flat()
      .filter((raw) => stateOf(raw) !== 'open')
      .map((raw) => {
        const last = fills
          .filter(({ orderId }) => orderId === raw.id)
          .reduce((ts, fill) => Math.max(ts, fill.ts), 0)
        return order(raw, stateOf(raw), last || null, fills)
      })
  },
})

type RawPosition = {
  token_id: string
  current_size: number
  avg_price: number | null
  current_price: number | null
  current_value: number | null
  entry_cost_usdc: number | null
  unrealized_pnl: number | null
}

const position = (raw: RawPosition): PositionNews => ({
  marketId: raw.token_id,
  side: 'long',
  size: raw.current_size,
  entry: raw.avg_price,
  mark: raw.current_price,
  liquidation: null,
  leverage: null,
  isolated: true,
  profit: raw.unrealized_pnl,
  worth: raw.current_value,
  margin: raw.entry_cost_usdc,
  maintenance: null,
})

function positions({ wallet }: Key): Ask<Array<PositionNews>> {
  const about = { user: wallet, status: 'OPEN', limit: '500' }
  const at = (more: Record<string, string>) =>
    `${DATA}/positions?${new URLSearchParams({ ...about, ...more })}`
  return {
    to: at({}),
    weight: 5,
    next: ({ pagination }: { pagination: { next_cursor?: string | null } }) =>
      pagination.next_cursor ? at({ cursor: pagination.next_cursor }) : null,
    read: (all: Array<{ data: Array<RawPosition> }>) =>
      all
        .flatMap(({ data }) => data)
        .filter(({ current_size: size }) => size > 0)
        .map(position),
  }
}

// What it tells by itself

type RawEvent =
  | ({
      event_type: 'order'
      type: 'PLACEMENT' | 'UPDATE' | 'CANCELLATION'
      timestamp: string
    } & RawOrder)
  | ({ event_type: 'trade' } & RawTrade)

const ACCOUNT = 'account'

/** Where an order is after something happened to it. */
function stateAfter(raw: Extract<RawEvent, { event_type: 'order' }>) {
  if (isAll(raw)) return 'filled'
  if (raw.type === 'CANCELLATION') return 'cancelled'
  // What takes only what is there never waits for the rest.
  return raw.type === 'PLACEMENT' &&
    raw.status === 'MATCHED' &&
    AT_MARKET.has(raw.order_type)
    ? 'cancelled'
    : 'open'
}

function readEvent(raw: RawEvent, key: Key): Array<News> {
  if (raw.event_type === 'trade') {
    const fills = fillsIn(raw, isMaker(key))
    return fills.length > 0 ? [{ on: ACCOUNT, fills }] : []
  }
  return raw.event_type === 'order'
    ? [
        {
          on: ACCOUNT,
          orders: [order(raw, stateAfter(raw), moment(raw.timestamp))],
        },
      ]
    : []
}

/** Whose connection this is, and whether it has said a word yet. */
const heldOn = (line: Line): Map<string, Key | true> => {
  const found = line.notes.get(ACCOUNT) as Map<string, Key | true> | undefined
  if (found) return found
  const begun = new Map<string, Key | true>()
  line.notes.set(ACCOUNT, begun)
  return begun
}

export const accountSocket: SocketRule = {
  url: () => 'wss://ws-subscriptions-clob.polymarket.com/ws/user',
  ping: { everyMs: 10_000, frame: () => 'PING' },
  // It says nothing to a key it knows and hangs up on one it does not. So its
  // answer to the first ping is what tells the two apart.
  join: ([key]: Array<Key>, _, line) => {
    heldOn(line).set('key', key)
    const { apiKey, secret, passphrase } = key
    return [
      JSON.stringify({ auth: { apiKey, secret, passphrase }, type: 'user' }),
      'PING',
    ]
  },
  leave: () => [],
  read: (frame: RawEvent | Array<RawEvent> | string, line) => {
    const held = heldOn(line)
    if (frame === 'PONG') {
      if (held.has('joined')) return ['pong']
      held.set('joined', true)
      return [{ on: ACCOUNT, joined: true }]
    }
    const key = held.get('key')
    if (typeof frame === 'string' || typeof key !== 'object') return []
    return [frame].flat().flatMap((each) => readEvent(each, key))
  },
}

/** As far from the best price as an order at market may go: a tenth of it. */
const reach = (best: number): number =>
  Math.min(0.05, Math.max(0.01, best * 0.1))

export const polymarketAccount: AccountFile = {
  keyFields: ['privateKey'],
  keyTrouble: ({ privateKey }) =>
    PRIVATE_KEY.test(privateKey)
      ? null
      : 'The private key of a wallet is 64 letters and digits',
  // A wallet without an account gets no key either.
  about: [profile, onTheChain, credentials],
  // It answers who has a key it knows, and nobody else.
  checkKey: (key) => ({ asks: [money(key)], read: () => null }),
  sign,
  ownId: (id) => id,

  noTriggers: true,
  walksBook: reach,
  takesMoney: ({ side, type }) => type === 'market' && side === 'buy',
  // How soon after an order it can be asked for one is said nowhere.
  tellsLate: true,

  place: (out, key) => ({
    to: '/order',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: describe(out, key),
    weight: 1,
    signed: true,
    urgent: true,
    read: (answer: RawPlaced) => placed(answer, out, amounts(out).gives),
  }),
  numberOf: (out, key) => numberOf(toSign(out, key), domainOf(out.market)),
  cancel: (_, id) => [
    {
      to: '/order',
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderID: id }),
      weight: 1,
      signed: true,
      urgent: true,
      read: () => {},
    },
  ],

  order: (_, which, key) =>
    'id' in which
      ? [withTrades(oneOrder(which.id), key, ([found]) => found ?? null)]
      : [],
  openOrders: (key) => withTrades(pages('/data/orders', {}), key, (all) => all),
  pastOrders,
  // What signs orders stays out of it.
  watch: ({ privateKey: _, ...key }) => [
    { name: ACCOUNT, socket: ACCOUNT, ask: key },
  ],

  balances: (key) => ({
    asks: [money(key)],
    read: ([all]: [Array<Balance>]) => all,
  }),
  positions,
}

const money = ({ kind }: Key): Ask<Array<Balance>> =>
  own(
    '/balance-allowance',
    { asset_type: 'COLLATERAL', signature_type: kind },
    ({ balance }: { balance: string }) => {
      const total = writeDecimal({ digits: BigInt(balance), places: 6 })
      return [{ currency: USDC, total, available: total }]
    },
  )
