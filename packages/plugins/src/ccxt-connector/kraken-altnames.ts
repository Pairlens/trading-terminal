// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Kraken's second name for its oldest pairs.
 *
 * Kraken lists `BTC/USD` as `XXBTZUSD`, and answers an order on it with the
 * short name, `XBTUSD`. ccxt knows the short names only on the instance that
 * downloaded the markets: `fetchMarkets` writes them to an option. Ours is
 * handed the table instead (`setMarkets`), so on an account every order on such
 * a pair came back as "XBTUSD": in the orders panel, in the fills, and to
 * whoever asks for the orders of BTC-USD.
 *
 * The names are worked out from the table, so whatever fills it fills them.
 * Checked on 2026-12-25 against all 1,441 pairs Kraken lists.
 */

import type { CcxtExchangeCtor, CcxtExchangeLike } from './types'

/**
 * The assets that still carry Kraken's old prefix: X for a coin, Z for money.
 * A closed list, because newer ones only look alike (`ZETA`, `XTER`).
 */
const PREFIXED = new Set([
  'XETC',
  'XETH',
  'XLTC',
  'XMLN',
  'XREP',
  'XXBT',
  'XXDG',
  'XXLM',
  'XXMR',
  'XXRP',
  'XZEC',
  'ZAUD',
  'ZCAD',
  'ZEUR',
  'ZGBP',
  'ZJPY',
  'ZUSD',
])

const shortName = (assetId: string): string =>
  PREFIXED.has(assetId) ? assetId.slice(1) : assetId

/** Every market whose short name is not its id, by that short name. */
export function krakenAltnames(
  markets: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const market of Object.values(markets ?? {})) {
    const { id, baseId, quoteId } = market as {
      id?: unknown
      baseId?: unknown
      quoteId?: unknown
    }
    if (typeof baseId !== 'string' || typeof quoteId !== 'string') continue
    const name = shortName(baseId) + shortName(quoteId)
    if (name !== id) out[name] = market
  }
  return out
}

export function withKrakenAltnames(Base: CcxtExchangeCtor): CcxtExchangeCtor {
  class KrakenBridge extends Base {
    // Every argument goes on: ccxt's own load passes its currencies second.
    override setMarkets = (
      ...args: Parameters<CcxtExchangeLike['setMarkets']>
    ): unknown => {
      const table = super.setMarkets(...args)
      if (this.options) {
        this.options['marketsByAltname'] = krakenAltnames(this.markets)
      }
      return table
    }
  }
  return KrakenBridge
}
