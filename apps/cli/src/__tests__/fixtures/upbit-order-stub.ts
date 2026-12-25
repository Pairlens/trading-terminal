// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Upbit REST for the CLI's order tests, preloaded into the CLI's own process
 * the way `okx-rest-stub.ts` is.
 *
 * Upbit because it has no demo account: a paper order that is not stopped
 * goes to the real one. It also needs one public request before an order, so
 * the fixture stays small.
 *
 * Every order request is written to stderr as `[order-sent] <body>` and
 * answered as accepted. Sockets are off, and an unknown URL throws.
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
  if (method === 'POST' && url.endsWith('/v1/orders')) {
    console.error(`[order-sent] ${String(init?.body)}`)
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
