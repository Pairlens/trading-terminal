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
  /** Where a broker's code goes, for somebody who sets one. */
  broker?: {
    name: string
    value: string
    in: 'message' | 'headers'
    note: string
  }
}

export interface ConnectorFacts {
  /** Of the library that made all this. */
  version: string
  /** Bytes a browser downloads, minified and with brotli. */
  sizes: {
    /** Without any exchange. */
    core: number
    /** With the first of `EXCHANGES`, the first two, and so on. */
    upTo: Array<number>
  }
  orders: Record<string, Leaves>
}
