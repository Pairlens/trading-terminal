// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pretend Kalshi: one question about the Fed with three answers, and the
 * window about bitcoin that is open now.
 *
 * It is asked at one address and told at another one, and never talks by
 * itself.
 */
import { generateKeyPairSync } from 'node:crypto'
import { fakeExchange } from './fake-exchange'
import { READ_NOT_SENT } from './order-wire'
import type { ExchangeAnswer } from './fake-exchange'

export const KALSHI_KEYS = {
  rsa: generateKeyPairSync('rsa', { modulusLength: 2048 }),
  ed25519: generateKeyPairSync('ed25519'),
}
const pem = ({ privateKey }: (typeof KALSHI_KEYS)['rsa']): string =>
  privateKey.export({ type: 'pkcs8', format: 'pem' }) as string

export const KALSHI_KEY_ID = 'a952bcbe-ec3b-4b5b-b8f9-11dae589608c'
export const KALSHI_ACCOUNT = {
  apiKey: KALSHI_KEY_ID,
  apiSecret: pem(KALSHI_KEYS.rsa),
}
/** The kind of key that Kalshi makes unless it is asked for the other one. */
export const KALSHI_NEW_KEY = {
  apiKey: KALSHI_KEY_ID,
  apiSecret: pem(KALSHI_KEYS.ed25519),
}

export const kalshiNo = (
  status: number,
  code: string,
  message = code,
  details?: string,
) => Response.json({ error: { code, message, details } }, { status })

const MINUTE = 60_000
const at = (ts: number) => new Date(ts).toISOString()

/** A question as Kalshi tells it, open and in steps of a cent. */
export const kalshiQuestion = (ticker: string, more: object = {}) => ({
  ticker,
  event_ticker: ticker.replace(/-[^-]+$/, ''),
  title: `Will it be ${ticker}?`,
  yes_sub_title: ticker,
  status: 'active',
  open_time: '2026-01-01T00:00:00Z',
  close_time: '2099-12-31T00:00:00Z',
  result: '',
  price_ranges: [{ start: '0.0000', end: '1.0000', step: '0.0100' }],
  last_price_dollars: '0.4000',
  previous_price_dollars: '0.3500',
  yes_bid_dollars: '0.3900',
  yes_ask_dollars: '0.4100',
  volume_fp: '1000.00',
  volume_24h_fp: '100.00',
  open_interest_fp: '500.00',
  rules_primary: 'Yes if it is.',
  rules_secondary: '',
  ...more,
})

export const FED = 'KXFED-27JAN'
export const HOLD = `${FED}-HOLD`
const FED_QUESTIONS = [
  kalshiQuestion(HOLD, {
    title: 'Will the Fed hold rates in January?',
    yes_sub_title: 'Hold',
  }),
  kalshiQuestion(`${FED}-H25`, {
    title: 'Will the Fed hike rates in January?',
    yes_sub_title: 'Hike 25bps',
  }),
]
const FED_EVENT = {
  event_ticker: FED,
  series_ticker: 'KXFED',
  title: 'Fed decision in January?',
  sub_title: 'On Jan 27, 2027',
  category: 'Economics',
  mutually_exclusive: true,
}
/** The same event the way its search tells it, which has other names. */
const FED_FOUND = {
  event_ticker: FED,
  event_title: FED_EVENT.title,
  series_ticker: 'KXFED',
  category: 'Economics',
  recent_volume: 100,
  total_volume: 1000,
  markets: FED_QUESTIONS.map((each) => ({
    ...each,
    yes_subtitle: each.yes_sub_title,
    open_ts: each.open_time,
    close_ts: each.close_time,
    volume: 2000,
  })),
}

export const UP = 'KXBTC15M-NOW-30'
const window = (now: number) => ({
  event_ticker: 'KXBTC15M-NOW',
  series_ticker: 'KXBTC15M',
  title: 'BTC 15 min',
  category: 'Crypto',
  mutually_exclusive: false,
  markets: [
    kalshiQuestion(UP, {
      title: 'BTC price up in next 15 mins?',
      yes_sub_title: 'Target Price: $48,539.68',
      open_time: at(now - 5 * MINUTE),
      close_time: at(now + 10 * MINUTE),
      floor_strike: 48_539.68,
    }),
  ],
})

/** An order it took, as its list tells of it. */
export const kalshiOrder = (more: object = {}) => ({
  order_id: 'o-1',
  client_order_id: 'made-on-its-own-page',
  ticker: HOLD,
  outcome_side: 'yes',
  book_side: 'bid',
  type: 'limit',
  status: 'resting',
  yes_price_dollars: '0.4000',
  no_price_dollars: '0.6000',
  fill_count_fp: '0.00',
  remaining_count_fp: '10.00',
  initial_count_fp: '10.00',
  taker_fees_dollars: '0.000000',
  maker_fees_dollars: '0.000000',
  created_time: '2026-12-30T08:00:00Z',
  last_update_time: '2026-12-30T08:00:00Z',
  ...more,
})

const PORTFOLIO: Record<string, ExchangeAnswer> = {
  '/portfolio/balance': { balance: 25_000, balance_dollars: '250.0000' },
  '/portfolio/orders': ({ query }) => ({
    orders: query['status'] === 'resting' ? [kalshiOrder()] : [],
    cursor: '',
  }),
  '/portfolio/fills': { fills: [], cursor: '' },
  '/portfolio/positions': { market_positions: [], cursor: '' },
  '/api_keys': {
    api_keys: [
      { api_key_id: KALSHI_KEY_ID, name: 'mine', scopes: ['read', 'write'] },
    ],
  },
}

const ANSWERS: Record<string, ExchangeAnswer> = {
  ...PORTFOLIO,
  [`/markets/${HOLD}`]: { market: FED_QUESTIONS[0] },
  [`/markets/${UP}`]: () => ({ market: window(Date.now()).markets[0] }),
  [`/events/${FED}`]: { event: { ...FED_EVENT, markets: FED_QUESTIONS } },
  '/events': ({ query }) => ({
    events: query['series_ticker'] === 'KXBTC15M' ? [window(Date.now())] : [],
    cursor: '',
  }),
  '/v1/search/series': { current_page: [FED_FOUND], next_cursor: '' },
  '/historical/cutoff': {
    market_settled_ts: '2026-11-25T00:00:00Z',
    trades_created_ts: '2026-11-25T00:00:00Z',
    orders_updated_ts: '2026-11-25T00:00:00Z',
  },
}

export function fakeKalshi(answers: Record<string, ExchangeAnswer> = {}) {
  return fakeExchange({
    answers: { ...ANSWERS, ...answers },
    prefix: '/trade-api/v2',
    notSent: () => kalshiNo(400, 'invalid_order', READ_NOT_SENT),
  })
}

/** Kalshi for whoever only wants to see an order: it lists what it is asked. */
export function kalshiSays(path: string): object {
  const at = path.replace('/trade-api/v2', '')
  const [, ticker] = /^\/markets\/([^/]+)$/.exec(at) ?? []
  if (ticker) return { market: kalshiQuestion(decodeURIComponent(ticker)) }
  return PORTFOLIO[at] ?? {}
}
