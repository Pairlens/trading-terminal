// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Upbit REST for the CLI's order tests, preloaded into the CLI's own process
 * the way `okx-rest-stub.ts` is.
 *
 * Upbit because it has no demo account: a paper order goes to the real one, to
 * be looked over, at an address of its own. It also needs little before an
 * order, so the fixture stays small: the list of markets, and a last price of
 * 50,000 for the limit.
 *
 * Every order is written to stderr as `[order-sent] <body>` and answered as
 * accepted, or not answered with `UPBIT_STUB_ANSWER=nothing`, and then nobody
 * says what became of it either. One that is only to be looked over is written as
 * `[looked-at] <body>`. Sockets are off, and an unknown URL throws.
 */
import { installOfflineSocketGuard } from '../../../../../packages/plugins/src/test-utils/offline'

installOfflineSocketGuard()

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  )

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input)
  const method = init?.method ?? 'GET'

  if (method === 'GET' && url.endsWith('/v1/market/all')) {
    return json([{ market: 'USDT-BTC', english_name: 'Bitcoin' }])
  }
  if (method === 'GET' && url.includes('/v1/candles/minutes/1?')) {
    return json([
      {
        market: 'USDT-BTC',
        candle_date_time_utc: '2026-12-28T00:00:00',
        opening_price: 50_000,
        high_price: 50_000,
        low_price: 50_000,
        trade_price: 50_000,
        timestamp: 1_798_416_000_000,
        candle_acc_trade_volume: 1,
      },
    ])
  }
  if (method === 'POST' && url.endsWith('/v1/orders/test')) {
    console.error(`[looked-at] ${String(init?.body)}`)
    return json({ uuid: 'nothing', market: 'USDT-BTC', state: 'wait' }, 201)
  }
  if (method === 'GET' && url.includes('/v1/order?identifier=')) {
    return Promise.reject(new Error('fetch failed'))
  }
  if (method === 'POST' && url.endsWith('/v1/orders')) {
    console.error(`[order-sent] ${String(init?.body)}`)
    if (process.env['UPBIT_STUB_ANSWER'] === 'nothing') {
      return Promise.reject(new Error('fetch failed'))
    }
    return json(
      {
        uuid: 'order-1',
        market: 'USDT-BTC',
        side: 'bid',
        ord_type: 'limit',
        state: 'wait',
      },
      201,
    )
  }
  throw new Error(`[upbit-order-stub] unexpected request: ${method} ${url}`)
}) as typeof globalThis.fetch
