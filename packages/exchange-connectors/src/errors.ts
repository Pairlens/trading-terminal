// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** What can go wrong, by what the caller can do about it. */

export type TroubleKind =
  /** The exchange turns this country away. Asking again does not help. */
  | 'region'
  /** Asked too often. `retryAfterMs` says when to come back. */
  | 'busy'
  /** Its API takes no requests from a web page, so only an app can ask it. */
  | 'needs-app'
  /** It has no such market, or no such candles for it. */
  | 'unlisted'
  /** It understood and said no. `said` holds its words. */
  | 'refused'
  /** It has no such order, or it is over already. */
  | 'gone'
  /** The key is wrong, expired, or may not do this. */
  | 'key'
  /** The key is fine, and nobody has opened an account there with it. */
  | 'no-account'
  /** Nothing came back, or its server failed. Trying again may help. */
  | 'network'
  /** Something came back that this version does not understand. */
  | 'unreadable'
  /** This connection was closed by whoever opened it. */
  | 'closed'

export type Trouble = {
  /** The exchange's own words, when it had any. */
  said?: string
  status?: number
  retryAfterMs?: number
  unsent?: boolean
  cause?: unknown
}

export class ExchangeError extends Error {
  readonly kind: TroubleKind
  /** The id of the exchange. */
  readonly exchange: string
  readonly said: string | null
  readonly status: number | null
  readonly retryAfterMs: number | null
  /** It never left, so the exchange cannot have done it. */
  readonly unsent: boolean

  constructor(
    kind: TroubleKind,
    exchange: string,
    message: string,
    trouble: Trouble = {},
  ) {
    super(
      message,
      trouble.cause === undefined ? undefined : { cause: trouble.cause },
    )
    this.name = 'ExchangeError'
    this.kind = kind
    this.exchange = exchange
    this.said = trouble.said ?? null
    this.status = trouble.status ?? null
    this.retryAfterMs = trouble.retryAfterMs ?? null
    this.unsent = trouble.unsent ?? false
  }
}

/** True for our own errors, also when two copies of the library are loaded. */
export function isExchangeError(error: unknown): error is ExchangeError {
  return error instanceof Error && error.name === 'ExchangeError'
}

/** Whether the same question may get an answer later. */
export function mayPass(error: unknown): boolean {
  if (!isExchangeError(error)) return true
  return (
    error.kind === 'busy' ||
    error.kind === 'network' ||
    error.kind === 'unreadable'
  )
}
