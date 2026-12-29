// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Takes ccxt's name off what we send.
 *
 * ccxt is an "API broker" at most exchanges and puts its own broker code on
 * every order, so that the exchange pays it a share of the trading fee. That
 * is on unless somebody takes it off, and there is no switch for it. An order
 * placed in Pairlens says nothing about ccxt.
 *
 * The code travels in four places, and each has its own answer:
 *
 * - **A header** (ByBit, KuCoin, Bitget, MEXC, Gate): dropped here, after the
 *   request was signed. No venue signs over these.
 * - **The `req_header` of a socket frame** (Gate): dropped here too.
 * - **The start of an order id** (Binance, OKX, HTX, Coinbase): ccxt only
 *   makes an id when it is given none, so both trading runtimes always give
 *   one (`newClientOrderId`).
 * - **A field of the order** (Crypto.com, and Polymarket's `builder`): the
 *   first in the venue's own class, the second by clearing the option.
 *
 * Setting the option to an empty string does nothing: ccxt reads one as
 * missing and falls back to its own code. `__tests__/no-marks.test.ts` reads
 * what every venue is sent, and fails when a ccxt update brings one back.
 */

const MARK_HEADERS =
  /^(referer|source|x-channel-api-code|x-gate-channel-id|kc-api-partner.*|kc-broker-name)$/i

/** Where ccxt's classes keep their broker codes. */
export const MARK_OPTIONS = ['broker', 'brokerId', 'partner', 'builder']

type Headers = Record<string, unknown>
type Signed = { headers?: Headers | undefined }
type Frame = { payload?: { req_header?: Headers } }

/** The parts of a ccxt class that carry a mark. A test's fake has none. */
type Marked = {
  options?: Record<string, unknown>
  headers?: Headers | undefined
  sign?: (...args: Array<unknown>) => Signed
  watch?: (
    url: unknown,
    messageHash: unknown,
    message?: unknown,
    ...rest: Array<unknown>
  ) => unknown
}

function withoutMarks(headers: Headers): Headers {
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => !MARK_HEADERS.test(name)),
  )
}

export function removeCcxtMarks(instance: object): void {
  const exchange = instance as Marked

  for (const option of MARK_OPTIONS) delete exchange.options?.[option]
  if (exchange.headers) exchange.headers = withoutMarks(exchange.headers)

  const sign = exchange.sign?.bind(exchange)
  if (sign) {
    exchange.sign = (...args) => {
      const request = sign(...args)
      return request.headers
        ? { ...request, headers: withoutMarks(request.headers) }
        : request
    }
  }

  const watch = exchange.watch?.bind(exchange)
  if (watch) {
    exchange.watch = (url, messageHash, message, ...rest) => {
      const payload = (message as Frame | undefined)?.payload
      if (!payload?.req_header) return watch(url, messageHash, message, ...rest)
      const { req_header, ...sent } = payload
      const kept = withoutMarks(req_header)
      return watch(
        url,
        messageHash,
        {
          ...(message as Frame),
          payload: {
            ...sent,
            ...(Object.keys(kept).length > 0 ? { req_header: kept } : {}),
          },
        },
        ...rest,
      )
    }
  }
}

/** An order's own id, in the one spelling every venue takes or shortens. */
export function newClientOrderId(): string {
  return crypto.randomUUID().replace(/-/g, '')
}
