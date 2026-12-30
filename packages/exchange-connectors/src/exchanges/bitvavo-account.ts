// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders for coins at Bitvavo.
 *
 * What is not obvious about it:
 * - It lets no web page sign a request, and any web page sign in on its socket.
 *   All it can be asked about an account it can be asked there, so everything
 *   here goes that way, from everywhere.
 * - A stop keeps its number and ours when its price comes.
 * - A no names the number it was asked under, like any other answer.
 * - What an order cost is known a moment after it filled. Until then a trade is
 *   not settled, and its fee is left out.
 * - The list of open orders is a tenth of all it lets a key ask in a minute.
 * - An order that is too far from the market is taken and put back at once, with
 *   the reason next to it.
 * - Every order and every cancel says who inside the account sent it, a number
 *   that is for the owner of the account alone. All of ours say 1.
 * - It has nowhere to practise.
 */

import { compare, decimal, divide, plus, writeDecimal } from '../core/decimal'
import { digest, hex, hmacSha256 } from '../core/hmac'
import { kindOf } from '../core/trigger'
import {
  MAY_NOT,
  codeIn,
  kindOf as kindOfNo,
  plain,
  refusal,
  says,
  socket,
} from './bitvavo-shared'
import type {
  AccountFile,
  Fill,
  News,
  OrderNews,
  OrderOut,
  Placed,
  Question,
  Say,
  SocketRule,
} from '../format'
import type { Key, OrderState, Side, TriggerKind } from '../types'
import type { Frame } from './bitvavo-shared'

type RawFill = {
  id: string
  timestamp: number
  amount: string
  price: string
  /** Less than zero is money back. Both are left out until it is settled. */
  fee?: string
  feeCurrency?: string
  settled?: boolean
}

type RawOrder = {
  orderId: string
  clientOrderId?: string | null
  market: string
  created: number
  updated: number
  status: string
  side: Side
  orderType: string
  /** One for so much money has none. */
  amount?: string
  price?: string
  triggerPrice?: string
  filledAmount?: string
  filledAmountQuote?: string
  feePaid?: string
  feeCurrency?: string
  /** Only where it was asked for. */
  fills?: Array<RawFill>
  restatementReason?: string
}

type RawMoney = { symbol: string; available: string; inOrder: string }

const ACCOUNT = 'account'

// Reading

const isAbove0 = (text: string | undefined): boolean =>
  text !== undefined && compare(decimal(text), decimal(0)) > 0

/** How many places the price of an order that filled in parts gets. */
const PLACES = 12

const STATES: Record<string, OrderState | undefined> = {
  filled: 'filled',
  canceled: 'cancelled',
  expired: 'cancelled',
}

const KINDS: Record<string, TriggerKind | undefined> = {
  stopLoss: 'stop',
  stopLossLimit: 'stop',
  takeProfit: 'target',
  takeProfitLimit: 'target',
}

const TOO_FAR = 'The price is too far from the market'
const ONLY_WAIT = 'It would have been filled at once, and it was only to wait'
/** Why it put an order back that it had only just taken. */
const PUT_BACK: Record<string, string | undefined> = {
  cancelOnPlacementPriceProtection: TOO_FAR,
  cancelOnExecutionPriceProtection: TOO_FAR,
  cancelOnReferencePriceProtection: TOO_FAR,
  cancelOnSpreadProtection:
    'Nobody trades anywhere near the last price right now',
  cancelOnSelfTradePrevention:
    'It would have traded with another order of the same account',
  cancelPostOnly: ONLY_WAIT,
  cancelPostOnlyOnAuctionMatching: ONLY_WAIT,
}

const feeOf = (
  amount: string | undefined,
  currency: string | undefined,
): Fill['fee'] =>
  amount === undefined || !currency ? null : { amount: plain(amount), currency }

function stateOf(raw: RawOrder): Pick<OrderNews, 'state' | 'why'> {
  const why = PUT_BACK[raw.restatementReason ?? '']
  const state = STATES[raw.status] ?? 'open'
  return state === 'cancelled' && why && !isAbove0(raw.filledAmount)
    ? { state: 'refused', why }
    : { state }
}

/** A stop or a target, by its name or else by where the price is now. */
function triggerOf(
  { side, orderType, triggerPrice, status }: RawOrder,
  last: number | undefined,
): Pick<OrderNews, 'trigger'> {
  if (!isAbove0(triggerPrice)) return {}
  const price = plain(triggerPrice as string)
  const kind =
    KINDS[orderType] ??
    // As long as it waits its price is still ahead, on one side or the other.
    (status === WAITS && last ? kindOf(side, Number(price) > last) : undefined)
  return kind ? { trigger: { kind, price } } : {}
}

function order(raw: RawOrder, last?: number): OrderNews {
  const { filledAmount: filled, filledAmountQuote: worth, fills } = raw
  const isLimit = /limit/i.test(raw.orderType)
  const hasTraded = isAbove0(filled)
  const isSettled = fills !== undefined && fills.every((each) => each.settled)
  return {
    id: raw.orderId,
    ownId: raw.clientOrderId ?? undefined,
    marketId: raw.market,
    side: raw.side,
    type: isLimit ? 'limit' : 'market',
    price: isLimit && raw.price ? plain(raw.price) : null,
    ...triggerOf(raw, last),
    ...(raw.amount ? { size: plain(raw.amount) } : {}),
    ...(filled ? { filled: plain(filled) } : {}),
    ...(hasTraded && worth
      ? {
          averagePrice: writeDecimal(
            divide(decimal(worth), decimal(filled as string), PLACES),
          ),
        }
      : {}),
    ...(hasTraded && isSettled
      ? { fee: feeOf(raw.feePaid, raw.feeCurrency) }
      : {}),
    ...stateOf(raw),
    createdAt: raw.created,
    updatedAt: raw.updated,
  }
}

const fill = (raw: RawFill, of: Omit<RawOrder, 'fills'>): Fill => ({
  id: raw.id,
  orderId: of.orderId,
  ownId: of.clientOrderId ?? null,
  marketId: of.market,
  side: of.side,
  price: plain(raw.price),
  size: plain(raw.amount),
  fee: feeOf(raw.fee, raw.feeCurrency),
  ts: raw.timestamp,
})

// Its connection

function news(frame: Frame): Array<News> {
  const { event, action, requestId } = frame
  const no = refusal(200, frame)
  if (action === 'authenticate') {
    return [{ denied: no?.said ?? 'It did not say why' }]
  }
  if (requestId !== undefined) return [{ answers: requestId, said: frame }]
  if (no) return [{ on: ACCOUNT, refused: no.said ?? '', kind: no.kind }]
  const raw = frame as unknown as RawOrder
  switch (event) {
    case 'authenticate':
      return frame.authenticated
        ? ['ready']
        : [{ denied: 'It did not say why' }]
    case 'subscribed':
      return [{ on: ACCOUNT, joined: true }]
    case 'order':
      return [{ on: ACCOUNT, orders: [order(raw)] }]
    case 'fill': {
      const { fillId, ...rest } = frame
      const each = { ...rest, id: fillId } as unknown as RawFill
      return [{ on: ACCOUNT, fills: [fill(each, raw)] }]
    }
    default:
      return []
  }
}

const CHANNEL = { channels: [{ name: ACCOUNT, markets: '*' }] }

export const bitvavoAccountSocket: SocketRule = {
  ...socket(news),
  waits: true,
  signIn: ({ apiKey, secret }, at) =>
    says('authenticate', {
      key: apiKey,
      signature: hex(hmacSha256(secret, `${at}GET/v2/websocket`)),
      timestamp: at,
    }),
  join: () => [says('subscribe', CHANNEL)],
  leave: () => [says('unsubscribe', CHANNEL)],
}

const ask = <T>(
  what: string,
  about: Record<string, unknown>,
  read: (answer: any) => T,
): Say<T> => ({
  socket: ACCOUNT,
  frame: (requestId) => says(what, { requestId, ...about }),
  read: ({ response }) => read(response),
})

// Orders

const WAITS = 'awaitingTrigger'
/** Who inside the account it was. */
const operatorId = 1

/** The form it wants an id in, of 32 hexadecimal digits. */
const spaced = (digits: string): string =>
  digits.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')

function ownId(id: string): string {
  const digits = id.replace(/-/g, '').toLowerCase()
  return spaced(
    /^[0-9a-f]{32}$/.test(digits) ? digits : hex(digest(id).slice(0, 16)),
  )
}

const TYPES: Record<TriggerKind, Record<OrderOut['type'], string>> = {
  stop: { market: 'stopLoss', limit: 'stopLossLimit' },
  target: { market: 'takeProfit', limit: 'takeProfitLimit' },
}

const lastOf = (id: string): Question<[id: string, last: number]> =>
  ask('getTickerPrice', { market: id }, ({ price }) => [id, Number(price)])

const NO_ORDERS =
  'This key may only look. Tick "Trade digital assets" next to "View access" where it was made'
/** The number of no order at all. */
const NOBODY = '00000000-0000-0000-0000-000000000000'

const cancel = (id: string, orderId: string) =>
  ask('privateCancelOrder', { market: id, orderId, operatorId }, () => {})

export const bitvavoAccount: AccountFile = {
  keyFields: ['apiKey', 'secret'],
  keyTrouble: ({ apiKey }: Key) =>
    apiKey.length === 64
      ? null
      : 'A key of Bitvavo has 64 characters, and this one does not',
  // Nothing says what a key may do. So it is told to cancel an order that nobody
  // ever placed: a key that may trade is told that there is none. Only a no that
  // is about something else, like a line that is down, is one for whoever asked.
  checkKey: () => ({
    ...cancel('BTC-EUR', NOBODY),
    read: () => null,
    orElse: (said) => {
      const code = codeIn(said)
      if (code === MAY_NOT) return { answer: NO_ORDERS }
      const kind = kindOfNo(code)
      return kind === 'gone' || kind === 'refused' ? { answer: null } : null
    },
  }),
  // No request of ours is signed.
  sign: ({ to, headers, body }) => ({ to, headers, body }),

  ownId,
  takesMoney: ({ type }) => type === 'market',
  place: (out) => {
    const { market, side, type, size, isMoney, price, trigger } = out
    return ask(
      'privateCreateOrder',
      {
        market: market.id,
        side,
        orderType: trigger ? TYPES[trigger.kind][type] : type,
        clientOrderId: out.id,
        operatorId,
        ...(isMoney ? { amountQuote: size } : { amount: size }),
        ...(type === 'limit' ? { price, timeInForce: 'GTC' } : {}),
        ...(out.postOnly ? { postOnly: true } : {}),
        ...(trigger
          ? {
              triggerAmount: trigger.price,
              triggerType: 'price',
              triggerReference: 'lastTrade',
            }
          : {}),
      },
      (raw: RawOrder): Placed => {
        const { id, filled, averagePrice } = order(raw)
        return { id, filled, averagePrice: averagePrice ?? undefined }
      },
    )
  },
  cancel: (market, id) => [cancel(market.id, id)],
  order: (market, which) => [
    ask(
      'privateGetOrder',
      {
        market: market.id,
        ...('id' in which
          ? { orderId: which.id }
          : { clientOrderId: which.ownId }),
      },
      (raw: RawOrder) => order(raw),
    ),
  ],
  openOrders: () => ({
    asks: [ask('privateGetOrdersOpen', {}, (all) => all)],
    more: ([all]: [Array<RawOrder>]) =>
      [
        ...new Set(
          all
            .filter((each) => each.status === WAITS && !KINDS[each.orderType])
            .map((each) => each.market),
        ),
      ].map(lastOf),
    read: ([all, ...prices]: [
      Array<RawOrder>,
      ...Array<[id: string, last: number]>,
    ]) => {
      const last = new Map(prices)
      return all.map((raw) => order(raw, last.get(raw.market)))
    },
  }),
  pastOrdersOf: ({ id }) => ({
    asks: [ask('privateGetOrders', { market: id, limit: 100 }, (all) => all)],
    read: ([all]: [Array<RawOrder>]) => all.map((raw) => order(raw)),
  }),
  fillsOf: ({ id }, orderId) =>
    ask('privateGetOrder', { market: id, orderId }, (raw: RawOrder) =>
      (raw.fills ?? [])
        .filter((each) => each.settled)
        .map((each) => fill(each, raw)),
    ),
  watch: () => [{ name: ACCOUNT, ask: ACCOUNT, socket: ACCOUNT }],

  balances: () => ({
    asks: [ask('privateGetBalance', {}, (all) => all)],
    read: ([all]: [Array<RawMoney>]) =>
      all
        .filter((each) => isAbove0(each.available) || isAbove0(each.inOrder))
        .map(({ symbol: currency, available, inOrder }) => ({
          currency,
          total: writeDecimal(plus(decimal(available), decimal(inOrder))),
          available: plain(available),
        })),
  }),
}
