// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An order as it left, and what the pretend exchanges next to this file agree
 * on: one price, one account, one size of a contract.
 */

export type WireMessage = {
  via: 'rest' | 'socket'
  host: string
  path: string
  /** Headers a venue reads its demo mode from, lower-cased. */
  headers: Record<string, string>
  /**
   * What the venue parses: the JSON or form body and the query together, or
   * the whole socket frame. A field in the wrong place inside a frame is a
   * field the venue does not read, so frames are left exactly as sent.
   */
  body: Record<string, unknown>
}

/** What an order comes back with when it got as far as the network. */
export const READ_NOT_SENT = 'order-wire: read, not sent'

/** The price every pretend exchange quotes, for the orders that need one. */
export const WIRE_PRICE = 60_000

/** Coins in one futures contract. Not 1, so that a mix-up shows. */
export const WIRE_CONTRACT = 0.001

export const WIRE_CREDENTIALS = {
  apiKey: 'Qk81PzL0aaaaaaaaaaaaa77Xw',
  apiSecret: 'c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0',
  passphrase: 'phrase',
}
