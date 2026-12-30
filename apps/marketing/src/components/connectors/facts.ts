// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What `scripts/connector-facts.ts` wrote down with the library itself.

/** A word of the order as you write it. */
export type Of = 'market' | 'side' | 'type' | 'size' | 'price' | 'id'

/** One thing an exchange is sent, under its own name for it. */
export interface Line {
  name: string
  value: string
  /** The word of yours it is. Left out, the exchange asks for it. */
  of?: Of
  /** One that is two of them in one word, like `buy-limit`. */
  also?: Of
  why?: string
}

/** One thing that a broker's code puts into an order. */
export interface MarkLine {
  name: string
  value: string
  in: 'message' | 'headers'
  /** It stands in front of this word of yours, in a field that is there already. */
  joins?: Of
  why?: string
}

export interface Leaves {
  market: Partial<Record<'base' | 'quote' | 'settle' | 'outcome', string>>
  price: string
  size: string
  /** Host and path. */
  to: string
  via: 'rest' | 'socket'
  /** The names of what stands above the message, where there is something. */
  headers: Array<string>
  lines: Array<Line>
  /** What a code of your own adds. Left out where an exchange knows no such
   * thing, and the library takes none. */
  broker?: {
    /** What you set. */
    write: Record<string, string>
    lines: Array<MarkLine>
  }
}

export interface ConnectorFacts {
  /** Of the library that made all this. */
  version: string
  /** Bytes a browser downloads, minified and with brotli. */
  sizes: {
    /** With the first of `EXCHANGES`, the first two, and so on, for an app that
     * shows prices and places no orders (`okxPrices`). */
    prices: Array<number>
    /** The same with everything (`okx`). */
    orders: Array<number>
  }
  orders: Record<string, Leaves>
}
