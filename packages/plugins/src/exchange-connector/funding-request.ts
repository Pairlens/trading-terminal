// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What somebody can ask of `market-data:funding`, whoever answers it. */

export type FundingRatesRequest = {
  action: 'funding-rates'
  pairs?: Array<string>
  /**
   * Base assets to resolve against the venue's own markets table, for venues
   * that cannot sweep. Ignored by venues that answer every contract in one
   * call — they return everything and the caller ranks it.
   */
  bases?: Array<string>
  limit?: number
}

export type OpenInterestRequest = {
  action: 'open-interest'
  pairs: Array<string>
  history?: boolean
}

export type FundingHistoryRequest = {
  action: 'funding-history'
  pair: string
  limit?: number
}

/** What every contract of the venue costs. */
export type PerpQuotesRequest = { action: 'quotes' }

export type FundingRequest =
  | FundingRatesRequest
  | OpenInterestRequest
  | FundingHistoryRequest
  | PerpQuotesRequest

/** Parse an execute payload into a request, or explain what it is missing. */
export function parseFundingRequest(
  params: Record<string, unknown>,
): FundingRequest {
  const action = String(params['action'] ?? 'funding-rates')
  if (action === 'funding-rates') {
    return {
      action: 'funding-rates',
      ...(Array.isArray(params['pairs'])
        ? { pairs: params['pairs'].map((p) => String(p)) }
        : {}),
      ...(Array.isArray(params['bases'])
        ? { bases: params['bases'].map((b) => String(b)) }
        : {}),
      ...(typeof params['limit'] === 'number'
        ? { limit: params['limit'] }
        : {}),
    }
  }
  if (action === 'open-interest') {
    const pairs = Array.isArray(params['pairs'])
      ? params['pairs'].map((p) => String(p))
      : []
    return {
      action: 'open-interest',
      pairs,
      ...(params['history'] === true ? { history: true } : {}),
    }
  }
  if (action === 'funding-history') {
    const pair = String(params['pair'] ?? '')
    if (!pair) throw new Error("funding-history requires a 'pair'")
    return {
      action: 'funding-history',
      pair,
      ...(typeof params['limit'] === 'number'
        ? { limit: params['limit'] }
        : {}),
    }
  }
  if (action === 'quotes') return { action: 'quotes' }
  throw new Error(`Unsupported funding action '${action}'`)
}
