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
 *   Contracts are counted as the exchange itself counts them, because that is
 *   the list the screens know: one of bitcoin is 0.0001 at OKX, and a whole one
 *   on its demo. An exchange without one looks a paper order over and does
 *   nothing with it, so what comes back is a yes with no order behind it.
 * - Prices and sizes are fitted to the market before they go: a limit price
 *   never gets worse than the one asked for, and a size never gets bigger.
 */

import {
  contractsInCoins,
  fitPrice,
  fitSize,
  isExchangeError,
} from '@pairlens/fast-exchange-connectors'
import {
  AccountKeyError,
  isAccountKeyError,
  isGeoRestrictedError,
} from '@pairlens/market-engine/errors'
import { redactSecrets } from '../lib/redact-secrets'
import { opensSomething } from '../venue-countries'
import { newClientOrderId } from './own-id'
import { pairOf as pairByList } from './kept-markets'
import { appError } from './network'
import type {
  Account,
  AccountOrder,
  Balance,
  CancelAnswer,
  ErrorKind,
  Exchange,
  Key,
  Market,
  MarketKind,
  MarketName,
  Order,
  OrderAnswer,
  OrderSize,
  OutcomeName,
  Position,
  StopAndTarget,
  StreamState,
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
import type { NormalizedPredictionPosition } from './predictions'

/** A feed the exchange refused is asked for again, each time twice as late. */
const ASK_AGAIN_MS = 2_000
const ASK_AGAIN_AT_MOST_MS = 60_000

/** Errors the terminal has a name for, and something to do about. */
const HAS_A_NAME = new Set<ErrorKind>([
  'region',
  'needs-app',
  'busy',
  'network',
])

/** Somebody without an account there may open one in the meantime. */
const NOBODY_THERE_MS = 5 * 60_000

type Slot = CexSlot<CexCredentials>
type PairOf = (market: Market) => string
type Closed = Array<NormalizedOrderUpdate>
type Accepted = Extract<OrderAnswer, { state: 'accepted' }>
type NotDone = Extract<
  OrderAnswer | CancelAnswer,
  { state: 'refused' | 'unknown' }
>

/** What an exchange has to say about its accounts. */
export type AccountRules = {
  /**
   * What somebody typed in Pairlens as the key the library wants. That of a
   * wallet has one word, `privateKey`.
   */
  keyOf: (credentials: CexCredentials) => Key
  /**
   * Where the account was opened, for an exchange that is several companies.
   * Left out it is wherever its owner is.
   */
  homeOf?: (slot: Slot) => string
  /** What to tell somebody whose key was refused with these words. */
  aboutKey: (words: string, slot: Slot) => string
  /**
   * Throws where somebody may not trade. Asked before an order that opens, and
   * never before one that closes or a cancel: getting out always works.
   */
  tradeGeoCheck?: (slot: Slot) => void
  /**
   * Throws where the exchange has no accounts at all. Then there is nothing to
   * read and nothing to close either, and its prices are all there is.
   */
  accountGeoCheck?: (slot: Slot) => void
  /** Its money is the money of the spot connector, read again. */
  sameMoneyAsSpot?: true
}

export type AccountsOptions = AccountRules & {
  name: string
  kind: MarketKind
  /** It tells what closed one market at a time. */
  pastIsPerMarket: boolean
  /** The exchange itself, or its test network. */
  exchange: (mode: Slot['mode']) => Exchange
  marketOf: (pair: string) => MarketName | OutcomeName
  /** What we call a market. Left out, it goes by what the exchange calls it. */
  pairOf?: PairOf
  askAgainMs?: number
}

export type Accounts = Pick<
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

/** Coins as contracts, without what a computer adds: 0.07 / 0.01 is not 7. */
const contracts = (coins: number, { contractSize }: Market): number =>
  Number((coins / contractSize).toPrecision(12))
const inContracts = (coins: string, market: Market): string =>
  market.contractSize === 1 ? coins : String(contracts(Number(coins), market))

export function orderUpdate(
  order: AccountOrder,
  pairOf: PairOf = pairByList,
): NormalizedOrderUpdate {
  const { market, trigger, state, fee } = order
  const isFilling = state === 'open' && Number(order.filled) > 0
  return {
    ...(trigger
      ? {
          triggerOrder: true,
          triggerPrice: trigger.stop ?? trigger.target ?? '',
        }
      : // The other half has the trigger, and goes when this one goes.
        order.paired
        ? { pairedWithStop: true }
        : {}),
    orderId: order.id,
    pair: pairOf(market),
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
  pair: pairByList(market),
  side: position.side,
  contracts: contracts(Number(position.size), market),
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

/** What somebody holds of an answer, and what it has paid. */
export function outcomeRow(
  { market, side, size, entry }: Position,
  pairOf: PairOf = pairByList,
): NormalizedPredictionPosition {
  const { label, question, endsAt, paid } = market.outcome ?? {
    label: market.id,
    question: market.id,
    endsAt: null,
    paid: null,
  }
  const count = contracts(Number(size), market)
  return {
    pairKey: pairOf(market),
    outcomeLabel: label,
    contracts: String(count),
    side,
    marketTitle: question,
    ...(entry === null ? {} : { avgPrice: String(entry) }),
    ...say('endMs', endsAt),
    ...(paid === null
      ? {}
      : {
          resolved: true,
          payout: String(Number((count * paid).toPrecision(12))),
        }),
  }
}

/**
 * The largest size up to this one that the market takes. Money is cut where a
 * price would be: nobody says what else is fine.
 */
function sizeOf(
  { size, tgtCcy }: OrderParams,
  market: Market,
  shown: Market,
): OrderSize {
  switch (tgtCcy) {
    case 'quote_ccy':
      return { money: fitPrice(market, size, 'down') }
    case 'base_ccy':
      return fitSize(market, { coins: size })
    default:
      return fitSize(
        market,
        shown.contractSize === market.contractSize
          ? { contracts: size }
          : { coins: contractsInCoins(shown, size) },
      )
  }
}

/** Prices to wait for, in the steps of the market. Null when there are none. */
function waitsFor(
  market: Market,
  stop: string | undefined,
  target: string | undefined,
): StopAndTarget | null {
  const near = (price: string) => fitPrice(market, price)
  if (stop) {
    return { stop: near(stop), ...(target ? { target: near(target) } : {}) }
  }
  return target ? { target: near(target) } : null
}

/**
 * An order of the terminal as the library takes it, fitted to its market.
 * `shown` is the one its contracts were counted by.
 */
export function libraryOrder(
  order: OrderParams,
  market: Market,
  shown = market,
): Order {
  const { side, bracket } = order
  const single = order.trigger
  const isStop = single?.triggerType === 'sl'
  const trigger = bracket
    ? waitsFor(market, bracket.stopPrice, bracket.targetPrice)
    : waitsFor(
        market,
        isStop ? single.triggerPrice : undefined,
        isStop ? undefined : single?.triggerPrice,
      )
  const exits = waitsFor(
    market,
    order.exits?.stopPrice,
    order.exits?.targetPrice,
  )
  const common = {
    clientOrderId: order.clientOrderId ?? newClientOrderId(),
    mode: order.mode,
    market,
    side,
    size: sizeOf(order, market, shown),
    ...(order.reduceOnly ? { reduceOnly: true } : {}),
    ...(order.leverage === undefined ? {} : { leverage: order.leverage }),
    ...(trigger ? { trigger } : {}),
    ...(exits ? { exits } : {}),
  }
  if (order.type === 'market') return { ...common, type: 'market' }
  return {
    ...common,
    type: 'limit',
    price: fitPrice(market, order.price ?? '', side === 'buy' ? 'down' : 'up'),
  }
}

// The hooks

export function createAccounts(options: AccountsOptions): Accounts {
  const { name, kind, marketOf, pastIsPerMarket, pairOf = pairByList } = options
  const accounts = new Map<Slot, Account>()
  /** What closed, while it is asked for: the shell asks once for each market. */
  const histories = new Map<Slot, Map<string, Promise<Closed>>>()
  /** Whose key the exchange has said yes to. */
  const checked = new WeakSet<Account>()

  const accountOf = (slot: Slot): Account => {
    const there = accounts.get(slot)
    if (there) return there
    options.accountGeoCheck?.(slot)
    const exchange = options.exchange(slot.mode)
    exchange.setRegion(slot.country || null)
    const { credentials, privateKey } = slot
    const account = exchange.connect({
      key: privateKey
        ? async () => {
            const secret = await privateKey()
            if (secret)
              return options.keyOf({ ...credentials, privateKey: secret })
            throw new Error(
              'This wallet is locked: unlock it to place or read orders',
            )
          }
        : options.keyOf(credentials),
      ...(options.homeOf ? { region: options.homeOf(slot) } : {}),
    })
    accounts.set(slot, account)
    return account
  }

  /** What one contract is on the exchange itself, by pair. */
  const contractSizes = new Map<string, number>()
  const hasOwnSizes = ({ mode }: Slot) => kind === 'perp' && mode === 'paper'
  const learnSizes = async (slot: Slot): Promise<void> => {
    if (!hasOwnSizes(slot)) return
    for (const market of await options.exchange('live').markets()) {
      contractSizes.set(pairOf(market), market.contractSize)
    }
  }
  /** A market of the test network, with contracts as the screens count them. */
  const shown = <T extends { market: Market }>(row: T): T => {
    const contractSize = contractSizes.get(pairOf(row.market))
    return contractSize
      ? { ...row, market: { ...row.market, contractSize } }
      : row
  }
  const orderRow = (order: AccountOrder) => orderUpdate(shown(order), pairOf)

  /** A sentence for a person, and never with a key in it. */
  const sentence = (error: unknown, slot: Slot): string => {
    const said = appError(error, name, slot.country)
    const words = said instanceof Error ? said.message : String(said)
    const isKey = isExchangeError(error) && error.kind === 'key' && error.said
    const { apiSecret, passphrase = '' } = slot.credentials
    return redactSecrets(isKey ? options.aboutKey(words, slot) : words, {
      apiSecret,
      passphrase,
    })
  }

  /** Who has no account there, which is normal for a wallet, and until when. */
  const nobodyThere = new WeakMap<Slot, number>()

  /** `nothing` is what somebody without an account has. */
  const read = async <T>(
    slot: Slot,
    nothing: NoInfer<T>,
    ask: (account: Account) => Promise<T>,
  ): Promise<T> => {
    if ((nobodyThere.get(slot) ?? 0) > Date.now()) return nothing
    try {
      return await ask(accountOf(slot))
    } catch (error) {
      if (isGeoRestrictedError(error)) throw error
      const kind = isExchangeError(error) ? error.kind : null
      if (kind === 'no-account') {
        nobodyThere.set(slot, Date.now() + NOBODY_THERE_MS)
        return nothing
      }
      // Why there was no key to sign with, in the words of whoever keeps it.
      const { cause } = error as Error
      if (slot.privateKey && kind === 'key' && cause) throw cause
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
    { id, filled, exitsRefused }: Accepted,
    market: Market,
  ): OrderResult => ({
    success: true,
    orderId: id,
    ...(filled === null ? {} : { filled: Number(inContracts(filled, market)) }),
    ...(exitsRefused === null ? {} : { without: exitsRefused }),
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

  const moneyRow = (balance: Balance): NormalizedBalance => ({
    ...balanceRow(balance),
    ...(balance.settles ? { settles: balance.settles } : {}),
    ...(options.sameMoneyAsSpot || balance.isShared
      ? { sameAsSpot: true }
      : {}),
  })

  /**
   * Where an exchange tells it one market at a time, only of the ones somebody
   * names: the last one traded, and those with something to catch up on.
   */
  const historyOf = async (
    slot: Slot,
    pair = slot.currentPair,
  ): Promise<Closed> => {
    const market = pastIsPerMarket ? await listed(slot, pair) : undefined
    if (market === null) return []
    const underway = histories.get(slot) ?? new Map<string, Promise<Closed>>()
    histories.set(slot, underway)
    const which = market?.id ?? ''
    const there = underway.get(which)
    if (there) return there
    const asked = read(slot, [], async (account) => {
      await learnSizes(slot)
      return (await account.pastOrders(market)).map(orderRow)
    }).finally(() => underway.delete(which))
    underway.set(which, asked)
    return asked
  }

  /** Null for no market, and for one it has not got (any more). */
  const listed = (slot: Slot, pair: string): Promise<Market | null> =>
    pair === ''
      ? Promise.resolve(null)
      : read(slot, null, async () => {
          try {
            return await options.exchange(slot.mode).market(marketOf(pair))
          } catch (error) {
            if (isExchangeError(error) && error.kind === 'unlisted') return null
            throw error
          }
        })

  return {
    placeOrder: async (order, slot) => {
      if (opensSomething(order)) options.tradeGeoCheck?.(slot)
      slot.currentPair = order.pair
      // Coins that are sold leave nothing behind to protect.
      if (kind === 'spot' && order.exits && order.side === 'sell') {
        return refuse(
          'Only a buy can bring a stop loss and a take profit on spot',
        )
      }
      try {
        const account = accountOf(slot)
        const market = await options
          .exchange(slot.mode)
          .market(marketOf(order.pair))
        await learnSizes(slot)
        const as = shown({ market }).market
        const answer = await account.placeOrder(libraryOrder(order, market, as))
        // Signing in is what opened it, or not.
        nobodyThere.delete(slot)
        switch (answer.state) {
          case 'accepted':
            return placed(answer, as)
          case 'checked':
            return { success: true, onlyLookedAt: true }
          default:
            return notDone(answer, 'place', slot)
        }
      } catch (error) {
        return refuse(sentence(error, slot))
      }
    },

    cancelOrder: async (orderId, pair, slot) => {
      try {
        const answer = await accountOf(slot).cancelOrder(marketOf(pair), {
          id: orderId,
        })
        return answer.state === 'cancelled'
          ? { success: true, orderId }
          : notDone(answer, 'cancel', slot)
      } catch (error) {
        return refuse(sentence(error, slot))
      }
    },

    // One list for all markets, whichever was asked for.
    fetchOpenOrders: (slot) =>
      read(slot, [], async (account) => {
        await check(account, slot)
        await learnSizes(slot)
        return (await account.openOrders()).map(orderRow)
      }),
    fetchOrderHistory: historyOf,
    fetchBalances: (slot) =>
      read(slot, [], async (account) =>
        (await account.balances()).map(moneyRow),
      ),
    ...(kind === 'perp'
      ? {
          fetchPositions: (slot) =>
            read(slot, [], async (account) => {
              await learnSizes(slot)
              return (await account.positions()).map(shown).map(positionRow)
            }),
        }
      : {}),
    ...(kind === 'outcome'
      ? {
          fetchPositions: (slot) =>
            read(slot, { positions: [] }, async (account) => ({
              positions: (await account.positions()).map((each) =>
                outcomeRow(each, pairOf),
              ),
            })),
        }
      : {}),

    createPrivateWsClient: (slot) =>
      watchAccount(
        () => accountOf(slot),
        // Orders are told as they come, or once their contracts can be counted.
        hasOwnSizes(slot) ? learnSizes(slot).catch(() => {}) : null,
        orderRow,
        moneyRow,
        options.askAgainMs ?? ASK_AGAIN_MS,
      ),

    release: (slot) => {
      accounts.get(slot)?.close()
      accounts.delete(slot)
      histories.delete(slot)
    },
  }

  /**
   * Anybody may read an account whose exchange is a chain, so a key that is
   * wrong or has run out would only show with the first order.
   */
  async function check(account: Account, slot: Slot): Promise<void> {
    if (checked.has(account)) return
    const wrong = await account.check()
    if (wrong) throw new AccountKeyError(options.aboutKey(wrong, slot))
    checked.add(account)
  }
}

/** Orders and money as they change, and how the feed is doing. */
function watchAccount(
  account: () => Account,
  ready: Promise<void> | null,
  orderRow: (order: AccountOrder) => NormalizedOrderUpdate,
  moneyRow: (balance: Balance) => NormalizedBalance,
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
    let refusals = 0

    const feed = (state: OrderFeedState['state'], at: number): void =>
      onOrder({ type: 'feed', state, since: at } satisfies OrderFeedState)

    const onState = (state: StreamState): void => {
      if (isOver || state.is === 'starting') return
      if (state.is === 'live') {
        if (since !== null) feed('up', since)
        since = null
        wasLive = true
        refusals = 0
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
      // Nobody has an account there, so there is nothing to hear.
      if (state.is === 'refused' && state.error.kind === 'no-account') {
        feed('none', since)
        end()
        return
      }
      if (state.is === 'refused') {
        const missing = since
        end()
        again = setTimeout(
          () => begin(missing),
          Math.min(askAgainMs * 2 ** refusals++, ASK_AGAIN_AT_MOST_MS),
        )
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
          mine.watchOrders((order) => {
            const tell = () => {
              if (!isOver) onOrder(orderRow(order))
            }
            if (ready) void ready.then(tell)
            else tell()
          }, onState),
          mine.watchBalances((all) => onBalances(all.map(moneyRow))),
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
