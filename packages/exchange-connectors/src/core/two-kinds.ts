// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * An account of an exchange that has two kinds of them.
 *
 * Which kind this one is only the exchange can say, so that is asked before the
 * first thing somebody wants from it. Once it has said it, this is that account
 * and nothing more.
 */

import { isExchangeError, mayPass } from '../errors'
import { keepAsking } from './watch'
import type { ExchangeError } from '../errors'
import type { Account } from './account'
import type { Stop } from './exchange'
import type { Hear, HearState } from './watch'

export type TwoKindsOptions = {
  mode: Account['mode']
  /** Asks which one it is, and opens it. */
  open: () => Promise<Account>
  /** What is said to whoever comes after `close`. */
  closed: () => ExchangeError
  /** For something that went wrong and is no answer of the exchange. */
  odd: (cause: unknown) => ExchangeError
  onClose: () => void
}

export function createTwoKinds(options: TwoKindsOptions): Account {
  let found: Account | null = null
  let asking: Promise<Account> | null = null
  let closed = false

  /** Asked once, and again only when nobody could say. */
  const account = (): Promise<Account> => {
    if (closed) return Promise.reject(options.closed())
    if (found) return Promise.resolve(found)
    asking ??= options
      .open()
      .then((opened) => {
        if (closed) {
          opened.close()
          throw options.closed()
        }
        found = opened
        return opened
      })
      .finally(() => (asking = null))
    return asking
  }

  const orRefused = async <T>(
    ask: (of: Account) => Promise<T>,
  ): Promise<T | { state: 'refused'; error: ExchangeError }> => {
    let of: Account
    try {
      of = await account()
    } catch (error) {
      return {
        state: 'refused',
        error: isExchangeError(error) ? error : options.odd(error),
      }
    }
    return ask(of)
  }

  const watch = <T>(
    listen: (of: Account) => (hear: Hear<T>, onState?: HearState) => Stop,
    hear: Hear<T>,
    onState?: HearState,
  ): Stop => {
    if (found) return listen(found)(hear, onState)
    onState?.({ is: 'starting' })
    let stop = keepAsking(account, {
      got: (of) => {
        stop = listen(of)(hear, onState)
      },
      failed: (error, retryInMs) =>
        onState?.(
          isExchangeError(error) && !mayPass(error)
            ? { is: 'refused', error }
            : { is: 'waiting', retryInMs, error, since: 0 },
        ),
    })
    return () => stop()
  }

  return {
    mode: options.mode,
    check: async () => (await account()).check(),
    placeOrder: (order) => orRefused((of) => of.placeOrder(order)),
    cancelOrder: (market, id) => orRefused((of) => of.cancelOrder(market, id)),
    order: async (...args) => (await account()).order(...args),
    openOrders: async () => (await account()).openOrders(),
    pastOrders: async (market) => (await account()).pastOrders(market),
    balances: async () => (await account()).balances(),
    positions: async () => (await account()).positions(),
    leverage: async (market) => (await account()).leverage(market),
    setLeverage: async (...args) => (await account()).setLeverage(...args),
    watchOrders: (hear, onState) =>
      watch((of) => of.watchOrders, hear, onState),
    watchBalances: (hear, onState) =>
      watch((of) => of.watchBalances, hear, onState),
    close: () => {
      if (closed) return
      closed = true
      found?.close()
      options.onClose()
    },
  }
}
