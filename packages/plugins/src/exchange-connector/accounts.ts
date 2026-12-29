// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Accounts of an exchange of our own library, as the terminal knows them.
 *
 * The library is strict: a price with a digit too many is refused, a read that
 * fails throws, and an order whose answer got lost is looked for. What is left
 * to do here is to say it in the terminal's shapes, and four rules:
 *
 * - Placing and cancelling never throw. The guarded order path takes a refusal
 *   as a result, with a sentence. One exception: a country where nobody may
 *   trade, which the terminal has a dialog for.
 * - A read that fails throws. An empty list says that there is nothing.
 * - A paper account lives on the exchange's test network, which is an exchange
 *   of its own here, with its own list of markets. No order can change sides.
 * - Prices and sizes are fitted to the market before they go: a limit price
 *   never gets worse than the one asked for, and a size never gets bigger.
 */

import {
  fitPrice,
  fitSize,
  isExchangeError,
} from '@pairlens/fast-exchange-connectors'
import {
  AccountKeyError,
  isAccountKeyError,
} from '@pairlens/market-engine/errors'
import { newClientOrderId } from '../ccxt-connector/no-marks'
import { redactSecrets } from '../ccxt-connector/orders'
import { perpPair } from './kept-markets'
import { appError } from './network'
import type {
  Account,
  AccountOrder,
  Balance,
  CancelAnswer,
  Exchange,
  Key,
  Market,
  MarketName,
  Order,
  OrderAnswer,
  Position,
  StreamState,
  TroubleKind,
} from '@pairlens/fast-exchange-connectors'
import type {
  NormalizedBalance,
  NormalizedOrderUpdate,
  NormalizedPosition,
  OrderFeedState,
  OrderParams,
  OrderResult,
} from '@pairlens/market-engine/types'
import type {
  CexConnectorSpec,
  CexCredentials,
  CexPrivateWsClient,
  CexSlot,
} from '../cex-connector'

/** A feed the exchange refused is asked for again after this long. */
const ASK_AGAIN_MS = 60_000

/** Errors the terminal has a name for, and something to do about. */
const HAS_A_NAME = new Set<TroubleKind>([
  'region',
  'needs-app',
  'busy',
  'network',
])

type Slot = CexSlot<CexCredentials>
type Accepted = Extract<OrderAnswer, { state: 'accepted' }>
type NotDone = Exclude<
  OrderAnswer | CancelAnswer,
  { state: 'accepted' | 'cancelled' }
>

export type PerpAccountsOptions = {
  name: string
  /** The exchange itself, or its test network. */
  exchange: (mode: Slot['mode']) => Exchange
  marketOf: (pair: string) => MarketName
  /** What somebody typed in Pairlens as the key the library wants. */
  keyOf: (credentials: CexCredentials) => Key
  /** What to do about a key that does not trade, as a sentence. */
  aboutKey: string
  tradeGeoCheck?: (slot: Slot) => void
  askAgainMs?: number
}

export type PerpAccounts = Pick<
  CexConnectorSpec<CexCredentials>,
  | 'createPrivateWsClient'
  | 'fetchOpenOrders'
  | 'fetchOrderHistory'
  | 'fetchBalances'
  | 'fetchPositions'
  | 'cancelOrder'
  | 'placeOrder'
  | 'release'
>

// The library's shapes as the terminal's

/** Coins as contracts. The one is almost always the other here. */
const inContracts = (coins: string, { contractSize }: Market): string =>
  contractSize === 1 ? coins : String(Number(coins) / contractSize)

export function orderUpdate(order: AccountOrder): NormalizedOrderUpdate {
  const { market, trigger, state, fee } = order
  const isFilling = state === 'open' && Number(order.filled) > 0
  return {
    ...(trigger ? { triggerOrder: true, triggerPrice: trigger.price } : {}),
    orderId: order.id,
    pair: perpPair(market),
    side: order.side,
    type: order.type,
    size: inContracts(order.size, market),
    price: order.price ?? '',
    fillSize: inContracts(order.filled, market),
    avgPrice: order.averagePrice ?? '',
    status:
      state === 'filled'
        ? 'filled'
        : state === 'open'
          ? isFilling
            ? 'partially_filled'
            : 'live'
          : 'cancelled',
    fee: fee?.amount ?? '',
    feeCcy: fee?.currency ?? '',
    ts: order.updatedAt,
    createdAt: order.createdAt,
  }
}

const balanceRow = ({
  currency,
  total,
  available,
}: Balance): NormalizedBalance => ({
  currency,
  available,
  // Eight digits, and none of what a computer adds behind them.
  frozen: String(Number((Number(total) - Number(available)).toFixed(8))),
  total,
})

/** A key of a row, only when the exchange said something. */
const say = <TKey extends string>(key: TKey, value: number | null) =>
  (value === null ? {} : { [key]: value }) as { [K in TKey]?: number }

const positionRow = ({
  market,
  ...position
}: Position): NormalizedPosition => ({
  pair: perpPair(market),
  side: position.side,
  contracts: position.size / market.contractSize,
  contractSize: market.contractSize,
  marginMode: position.isolated ? 'isolated' : 'cross',
  ...say('entryPrice', position.entry),
  ...say('markPrice', position.mark),
  ...say('liquidationPrice', position.liquidation),
  ...say('leverage', position.leverage),
  ...say('unrealizedPnl', position.profit),
  ...say('notionalUsd', position.worth),
  ...say('collateral', position.margin),
  ...say('maintenanceMargin', position.maintenance),
})

/** An order of the terminal as the library takes it, fitted to its market. */
export function libraryOrder(order: OrderParams, market: Market): Order {
  const { side, trigger, exits } = order
  const near = (price: string) => fitPrice(market, price)
  const common = {
    id: order.clientOrderId ?? newClientOrderId(),
    mode: order.mode,
    market,
    side,
    size: fitSize(market, { contracts: order.size }),
    ...(order.reduceOnly ? { reduceOnly: true } : {}),
    ...(trigger
      ? {
          trigger: {
            price: near(trigger.triggerPrice),
            kind:
              trigger.triggerType === 'sl'
                ? ('stop' as const)
                : ('target' as const),
          },
        }
      : {}),
    ...(exits
      ? {
          exits: {
            ...(exits.stopPrice ? { stop: near(exits.stopPrice) } : {}),
            ...(exits.targetPrice ? { target: near(exits.targetPrice) } : {}),
          },
        }
      : {}),
  }
  if (order.type === 'market') return { ...common, type: 'market' }
  return {
    ...common,
    type: 'limit',
    price: fitPrice(market, order.price ?? '', side === 'buy' ? 'down' : 'up'),
  }
}

// The hooks

export function createPerpAccounts(options: PerpAccountsOptions): PerpAccounts {
  const { name, marketOf } = options
  const accounts = new Map<Slot, Account>()
  /** Whose key the exchange has said yes to. */
  const checked = new WeakSet<Account>()

  const accountOf = (slot: Slot): Account => {
    const there = accounts.get(slot)
    if (there) return there
    const exchange = options.exchange(slot.mode)
    exchange.setRegion(slot.country || null)
    const account = exchange.connect({ key: options.keyOf(slot.credentials) })
    accounts.set(slot, account)
    return account
  }

  /** A sentence for a person, and never with a key in it. */
  const sentence = (error: unknown, slot: Slot): string => {
    const said = appError(error, name, slot.country)
    const words = said instanceof Error ? said.message : String(said)
    const isKey = isExchangeError(error) && error.kind === 'key' && error.said
    return redactSecrets(isKey ? `${words}. ${options.aboutKey}` : words, {
      key: slot.credentials.apiSecret,
    })
  }

  const read = async <T>(
    slot: Slot,
    ask: (account: Account) => Promise<T>,
  ): Promise<T> => {
    try {
      return await ask(accountOf(slot))
    } catch (error) {
      const kind = isExchangeError(error) ? error.kind : null
      if (kind && HAS_A_NAME.has(kind)) {
        throw appError(error, name, slot.country)
      }
      const words = sentence(error, slot)
      throw kind === 'key' || isAccountKeyError(error)
        ? new AccountKeyError(words)
        : new Error(words)
    }
  }

  const refuse = (error: string): OrderResult => ({ success: false, error })

  const placed = (
    { id, filled, butNot }: Accepted,
    market: Market,
  ): OrderResult => ({
    success: true,
    orderId: id,
    ...(filled === null ? {} : { filled: Number(inContracts(filled, market)) }),
    ...(butNot === null ? {} : { without: butNot }),
  })

  const notDone = (
    answer: NotDone,
    what: 'place' | 'cancel',
    slot: Slot,
  ): OrderResult => {
    const words = sentence(answer.error, slot)
    if (answer.state === 'unknown') {
      return {
        success: false,
        unsure: true,
        error: `${words}. Nobody could say what became of this order, so look at your open orders and positions on ${name} before you ${what} it again`,
      }
    }
    const { kind } = answer.error
    return refuse(
      what === 'place' && (kind === 'network' || kind === 'unreadable')
        ? `${words}. The order did not arrive there`
        : words,
    )
  }

  return {
    placeOrder: async (order, slot) => {
      if (!order.reduceOnly) options.tradeGeoCheck?.(slot)
      try {
        const account = accountOf(slot)
        const market = await options
          .exchange(slot.mode)
          .market(marketOf(order.pair))
        const asked = libraryOrder(order, market)
        // A position opened with another leverage than the ticket showed is
        // another position, so when it cannot be set there is no order. And an
        // order that cannot leave changes nothing.
        if (order.leverage !== undefined) {
          const objection = await account.objection(asked)
          if (objection) return refuse(sentence(objection, slot))
          await account.setLeverage(market, order.leverage)
        }
        const answer = await account.placeOrder(asked)
        return answer.state === 'accepted'
          ? placed(answer, market)
          : notDone(answer, 'place', slot)
      } catch (error) {
        return refuse(sentence(error, slot))
      }
    },

    cancelOrder: async (orderId, pair, slot) => {
      try {
        const answer = await accountOf(slot).cancelOrder(
          marketOf(pair),
          orderId,
        )
        return answer.state === 'cancelled'
          ? { success: true, orderId }
          : notDone(answer, 'cancel', slot)
      } catch (error) {
        return refuse(sentence(error, slot))
      }
    },

    // One list for all markets, whichever was asked for.
    fetchOpenOrders: (slot) =>
      read(slot, async (account) => {
        await check(account)
        return (await account.openOrders()).map(orderUpdate)
      }),
    fetchOrderHistory: (slot) =>
      read(slot, async (account) =>
        (await account.pastOrders()).map(orderUpdate),
      ),
    fetchBalances: (slot) =>
      read(slot, async (account) => (await account.balances()).map(balanceRow)),
    fetchPositions: (slot) =>
      read(slot, async (account) =>
        (await account.positions()).map(positionRow),
      ),

    createPrivateWsClient: (slot) =>
      watchAccount(() => accountOf(slot), options.askAgainMs ?? ASK_AGAIN_MS),

    release: (slot) => {
      accounts.get(slot)?.close()
      accounts.delete(slot)
    },
  }

  /**
   * Anybody may read an account whose exchange is a chain, so a key that is
   * wrong or has run out would only show with the first order.
   */
  async function check(account: Account): Promise<void> {
    if (checked.has(account)) return
    const wrong = await account.check()
    if (wrong) throw new AccountKeyError(`${wrong}. ${options.aboutKey}`)
    checked.add(account)
  }
}

/** Orders and money as they change, and how the feed is doing. */
function watchAccount(
  account: () => Account,
  askAgainMs: number,
): CexPrivateWsClient<CexCredentials> {
  const stops: Array<() => void> = []
  let again: ReturnType<typeof setTimeout> | null = null
  let isOver = false

  const start = (
    onOrder: (update: unknown) => void,
    onBalances: (balances: unknown) => void,
    from: number,
  ): void => {
    /** Since when an order may have gone by unheard. Null while none can. */
    let since: number | null = null
    let wasLive = false

    const feed = (state: OrderFeedState['state'], at: number): void =>
      onOrder({ type: 'feed', state, since: at } satisfies OrderFeedState)

    const onState = (state: StreamState): void => {
      if (isOver || state.is === 'starting') return
      if (state.is === 'live') {
        if (since !== null) feed('up', since)
        since = null
        wasLive = true
        return
      }
      if (since === null) {
        since =
          state.is === 'waiting' && state.since > 0
            ? state.since
            : wasLive
              ? Date.now()
              : from
        feed('down', since)
      }
      if (state.is === 'refused') {
        const missing = since
        end()
        again = setTimeout(() => begin(missing), askAgainMs)
      }
    }

    const end = (): void => {
      for (const stop of stops.splice(0)) stop()
    }

    const begin = (missing: number | null): void => {
      since = missing
      try {
        const mine = account()
        stops.push(
          mine.watchOrders((order) => onOrder(orderUpdate(order)), onState),
          mine.watchBalances((all) => onBalances(all.map(balanceRow))),
        )
      } catch {
        // Half a key. Whoever asks for the orders is told what is wrong.
        if (since === null) feed('down', from)
      }
    }
    begin(null)
  }

  return {
    connect: (_, __, ___, onOrder, onBalances) => {
      if (stops.length > 0 || isOver) return
      start(onOrder, onBalances, Date.now())
    },
    destroy: () => {
      isOver = true
      if (again) clearTimeout(again)
      for (const stop of stops.splice(0)) stop()
    },
  }
}
