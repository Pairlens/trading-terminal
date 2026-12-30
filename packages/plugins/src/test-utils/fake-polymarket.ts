// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Polymarket: one event about the Fed with two questions, and the
 * hour of bitcoin that is open now. It knows one wallet, and that one has an
 * account.
 */
import { fakeExchange } from './fake-exchange'
import { READ_NOT_SENT } from './order-wire'
import type { ExchangeAnswer } from './fake-exchange'

/** The best known private key there is. Never send anything to it. */
export const WALLET_KEY = `0x${'11'.repeat(32)}`
export const WALLET = '0x19e7e376e7c213b7e7e7e46cc70a5dd086daff2a'
/** The account that Polymarket makes for that wallet. */
export const ACCOUNT = '0x8154dedbdaaa46c07453e47b5b6c0ff60b8542b9'

export const polymarketNo = (status: number, error: string): Response =>
  Response.json({ error }, { status })

const HOUR = 3_600_000
const at = (ts: number) => new Date(ts).toISOString()

/** A question the way Polymarket tells it, half of it as text. */
export const polymarketQuestion = (
  slug: string,
  ids: [string, string],
  more: object = {},
) => ({
  conditionId: `0x${slug}`,
  slug,
  question: `Is it ${slug}?`,
  outcomes: '["Yes", "No"]',
  outcomePrices: '["0.4", "0.6"]',
  clobTokenIds: JSON.stringify(ids),
  version: 'v1',
  active: true,
  closed: false,
  acceptingOrders: true,
  enableOrderBook: true,
  orderPriceMinTickSize: 0.01,
  orderMinSize: 5,
  createdAt: '2026-01-01T00:00:00Z',
  endDate: '2099-12-31T00:00:00Z',
  volume: '1000',
  volume24hr: 100,
  liquidity: '5000',
  bestBid: 0.39,
  bestAsk: 0.41,
  ...more,
})

/** Its numbers are this long, and only the last digits tell these apart. */
const long = (end: number) => `7${'0'.repeat(70)}${100_000 + end}`

export const HOLD_ID = long(1)
export const NOT_HOLD_ID = long(2)
export const HOLD = 'FED-DECISION-JANUARY-NO-CHANGE-FED-RATES-YES'
export const NOT_HOLD = 'FED-DECISION-JANUARY-NO-CHANGE-FED-RATES-NO'
const FED = {
  id: '4242',
  slug: 'fed-decision-in-january',
  title: 'Fed decision in January?',
  tags: [{ label: 'Economy' }, { label: 'Fed Rates' }],
  negRisk: true,
  endDate: '2099-12-31T00:00:00Z',
  volume: 9000,
  liquidity: 5000,
}
const FED_QUESTIONS = [
  polymarketQuestion(
    'no-change-in-fed-interest-rates',
    [HOLD_ID, NOT_HOLD_ID],
    {
      question: 'No change in Fed interest rates in January?',
      groupItemTitle: 'No change',
      negRisk: true,
    },
  ),
  polymarketQuestion('fed-increases-interest-rates', [long(3), long(4)], {
    question: 'Will the Fed increase interest rates in January?',
    groupItemTitle: 'Increase',
    negRisk: true,
  }),
]
export const FED_EVENT = { ...FED, markets: FED_QUESTIONS }

export const UP = 'BTC-UPDOWN-1H-NOW-UP'
const windowEvent = (now: number, more: object) => ({
  id: '4343',
  slug: 'btc-updown-1h-now',
  title: 'Bitcoin Up or Down - This hour',
  tags: [{ label: 'Crypto' }],
  endDate: at(now + HOUR / 2),
  volume: 100,
  ...more,
})
export const windowQuestion = (now: number) =>
  polymarketQuestion('btc-updown-1h-now', [long(5), long(6)], {
    question: 'Bitcoin Up or Down - This hour',
    outcomes: '["Up", "Down"]',
    // The newer kind calls its numbers something else.
    version: 'v2',
    positionIds: [long(5), long(6)],
    clobTokenIds: JSON.stringify([long(7), long(8)]),
    resolutionSource:
      'https://data.chain.link/streams/btc-usd-twap-60s-streams',
    eventStartTime: at(now - HOUR / 2),
    endDate: at(now + HOUR / 2),
  })
/** `priceToBeat` is not known in its first two minutes. */
export const polymarketWindow = (now: number, priceToBeat?: number) => ({
  ...windowEvent(now, { eventMetadata: priceToBeat ? { priceToBeat } : null }),
  markets: [windowQuestion(now)],
})

/** A resting order, as its list tells of it. */
export const polymarketOrder = (more: object = {}) => ({
  id: '0xa1',
  asset_id: HOLD_ID,
  market: FED_QUESTIONS[0].conditionId,
  side: 'BUY',
  status: 'LIVE',
  original_size: '10',
  size_matched: '0',
  price: '0.4',
  order_type: 'GTC',
  created_at: 1_798_617_600,
  ...more,
})

const page = (data: Array<object>) => ({ data, next_cursor: 'LTE=' })

const ANSWERS: Record<string, ExchangeAnswer> = {
  '/public-profile': { proxyWallet: ACCOUNT },
  '/auth/derive-api-key': {
    apiKey: '9180014b-33c8-9240-a14b-bdca11c0a465',
    secret: 'c2VjcmV0LV9zZWNyZXQ_c2VjcmV0LV9zZWNyZXQ_MDA=',
    passphrase: 'pass',
  },
  '/balance-allowance': { balance: '250000000', allowances: {} },
  '/data/orders': page([polymarketOrder()]),
  '/data/trades': page([]),
  '/v2/positions': { data: [], pagination: { next_cursor: null } },
  // Everybody it knows, whatever it is asked for, as long as it is of the lot.
  '/markets': ({ query }) =>
    [
      ...FED_QUESTIONS.map((each) => ({ ...each, events: [FED] })),
      {
        ...windowQuestion(Date.now()),
        events: [windowEvent(Date.now(), {})],
      },
    ].filter((each) =>
      `${each.clobTokenIds}${'positionIds' in each ? each.positionIds : ''}`.includes(
        query['clob_token_ids'],
      ),
    ),
  '/events': ({ query }) => {
    if (query['series_slug'] === 'btc-up-or-down-hourly') {
      return [polymarketWindow(Date.now(), 48_620.77)]
    }
    return query['series_slug'] ? [] : [FED_EVENT]
  },
  [`/events/${FED.id}`]: FED_EVENT,
  // Nothing is at the address that a key of ours looks like.
  ...Object.fromEntries(
    [HOLD, NOT_HOLD, HOLD.slice(0, -4).toLowerCase()].map((slug) => [
      `/events/slug/${slug}`,
      () => polymarketNo(404, 'event not found'),
    ]),
  ),
  '/public-search': { events: [FED_EVENT] },
  '/v2/prices-history': ({ query }) => ({
    data: [{ timestamp: Number(query['start']), price: 0.4 }],
    pagination: { next_cursor: null },
  }),
  '/book': {
    asset_id: HOLD_ID,
    timestamp: '1798627422045',
    bids: [{ price: '0.39', size: '500' }],
    asks: [{ price: '0.41', size: '500' }],
  },
}

export function fakePolymarket(answers: Record<string, ExchangeAnswer> = {}) {
  return fakeExchange({
    answers: { ...ANSWERS, ...answers },
    notSent: () => polymarketNo(400, READ_NOT_SENT),
    hears: (frame, socket) => {
      if (frame === 'PING') queueMicrotask(() => socket.says('PONG'))
      return false
    },
  })
}

/** Polymarket for whoever only wants to see an order: every wallet has an account. */
export function polymarketSays(url: URL): object {
  const answers: Record<string, ExchangeAnswer> = {
    ...ANSWERS,
    '/public-profile': () => polymarketNo(404, 'profile not found'),
    '/deployed': { deployed: true },
  }
  const { host, pathname: path, searchParams } = url
  const answer = answers[path] ?? {}
  return typeof answer === 'function'
    ? (answer({
        host,
        path,
        method: 'GET',
        headers: {},
        query: Object.fromEntries(searchParams),
        body: undefined,
      }) as object)
    : answer
}
