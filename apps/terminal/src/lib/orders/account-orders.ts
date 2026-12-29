// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The orders of one account, from the moment it is connected until it goes.
 *
 * An exchange tells us about an order the moment something happens to it, and
 * tells it once. While that feed is refused or cut off, a stop loss can go off
 * without anybody hearing it: the order stays open on screen, and its loss is
 * missing from the daily limit. So the feed is not simply believed:
 *
 * - The connector says when it is down and when it is back (`OrderFeedState`),
 *   and every gap is made up for by asking for the orders once.
 * - A feed that stays down is said to the person, and the orders are asked for
 *   every half minute until it is back.
 * - Venues without a feed (chains, prediction markets) are asked the same way,
 *   but only while an order of ours waits there.
 * - Whatever fails here is done again, with more time in between each time.
 */
import type {
  NormalizedOrderUpdate,
  OrderFeedState,
} from '@pairlens/market-engine/types'
import type { OrderEvent } from '@/stores/order-events-store'

/** After something failed. Twice as long each time, up to the longest. */
const RETRY_MS = 5_000
const LONGEST_RETRY_MS = 5 * 60_000
/** A feed that is back within this was a hiccup, and no news to anybody. */
const HICCUP_MS = 20_000
/** How often the orders are asked for while nobody sends them. */
const ASK_MS = 30_000
/** An order that was just placed takes a moment to be on the exchange's list. */
const PLACED_MS = 1_000
/** How far the exchange's clock and this computer's may be apart. */
const CLOCKS_MS = 10_000
/** How often to look for an order that is on neither list yet. */
const LOOKS = 3

export type KnownOrder = Pick<
  OrderEvent,
  'orderId' | 'pair' | 'fillSize' | 'status'
>

/**
 * `unread`: the account does not answer at all. `unheard`: it answers, but
 * sends no updates. `fine`: either of them is over. `gone`: the account is, and
 * with it whatever was said about it.
 */
export type AccountNews = 'unread' | 'unheard' | 'fine' | 'gone'

export type Account = {
  /** Hands the account to its connector. */
  connect: () => Promise<unknown>
  /** Once that has worked: what else hangs on it. */
  onConnected?: () => void
  /** Left out for a wallet, because chains send no order updates. */
  listen?: (hear: (data: unknown) => void) => () => void
  /**
   * What rests, and some of what closed. With `pairs`, whatever may have been
   * missed: some venues only say what closed one market at a time.
   */
  list: (pairs?: Array<string>) => Promise<unknown>
  /** The orders of this account the terminal has already. */
  known: () => Array<KnownOrder>
  show: (order: NormalizedOrderUpdate) => void
  /** Towards the daily loss limit. */
  count?: (order: NormalizedOrderUpdate, at: number) => void
  /** Orders moved while nobody heard it, so the balances did too. */
  onCaughtUp?: () => void
  /** `why`: the error behind an account that is `unread`. */
  tell?: (news: AccountNews, why?: unknown) => void
  /**
   * One key also signs in at the exchange's futures side, where most people
   * never opened an account. No answer is normal there until it gave one.
   */
  mayBeClosed?: boolean
}

export type FollowedAccount = {
  /** An order was placed: have a look, if nobody is going to say. */
  look: () => void
  stop: () => void
}

const rests = (order: KnownOrder) =>
  order.status === 'live' || order.status === 'partially_filled'

const filled = (order: KnownOrder) => Number(order.fillSize) || 0

/** Two answers cross on their way: a closed order never opens again. */
const isOlder = (order: KnownOrder, than: KnownOrder) =>
  (rests(order) && !rests(than)) || filled(order) < filled(than)

function isFeedState(data: unknown): data is OrderFeedState {
  return (data as OrderFeedState | null)?.type === 'feed'
}

/** A "no" that stays one until the settings change, and then we start anew. */
function isForGood(error: unknown): boolean {
  const name = error instanceof Error ? error.name : ''
  return name === 'GeoRestrictedError' || name === 'PlatformRestrictedError'
}

const notIn = (
  orders: Array<KnownOrder>,
  list: Array<NormalizedOrderUpdate>,
): Array<KnownOrder> => {
  const names = new Set(list.map((order) => order.orderId))
  return orders.filter((order) => !names.has(order.orderId))
}

const isOffline = () =>
  typeof navigator !== 'undefined' && navigator.onLine === false

export function followAccount(account: Account): FollowedAccount {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let busy = false
  let fails = 0
  let failingFrom = 0

  let connected = false
  let answered = false
  /** It has no orders to ask for. */
  let mute = false
  let stopListening = () => {}

  let feed: OrderFeedState['state'] = account.listen ? 'up' : 'none'
  let downAt = 0
  /** Since when an update may have gone by unheard. Null: every one is heard. */
  let since: number | null = null
  let looks = 0
  /** Something was placed, and nobody is going to say what became of it. */
  let placed = false
  let said: AccountNews = 'fine'

  function tell(news: AccountNews, why?: unknown) {
    if (news === said) return
    said = news
    account.tell?.(news, why)
  }

  function missedSince(at: number | null) {
    if (at !== null) since = since === null ? at : Math.min(since, at)
  }

  function hear(data: unknown) {
    if (stopped) return
    if (isFeedState(data)) {
      if (data.state === 'down' && feed !== 'down') downAt = Date.now()
      feed = data.state
      looks = 0
      missedSince(data.since)
      if (!busy) plan(untilNext())
      return
    }
    const order = data as NormalizedOrderUpdate | null
    if (!order?.orderId) return
    account.show(order)
    account.count?.(order, order.ts)
  }

  const isHiccup = () => Date.now() - downAt < HICCUP_MS

  /** How long until the orders are asked for again. Null: no need to. */
  function untilNext(): number | null {
    if (mute) return null
    if (placed) return PLACED_MS
    if (feed === 'none') return ASK_MS
    if (feed === 'down') {
      return isHiccup() ? HICCUP_MS - (Date.now() - downAt) : ASK_MS
    }
    if (since === null) return null
    return looks === 0 ? 0 : ASK_MS
  }

  function plan(ms: number | null) {
    if (timer) clearTimeout(timer)
    timer = null
    if (stopped || ms === null) return
    timer = setTimeout(() => void step(), ms)
  }

  async function step(): Promise<void> {
    plan(null)
    if (stopped || busy) return
    busy = true
    let next: number | null
    try {
      if (!connected) await connect()
      if (!stopped) await read()
      fails = 0
      next = untilNext()
    } catch (error) {
      if (stopped) return
      console.warn('[orders] An account did not answer:', error)
      if (fails === 0) failingFrom = Date.now()
      if (isNews() && !isOffline()) tell('unread', error)
      next = isForGood(error)
        ? null
        : Math.min(RETRY_MS * 2 ** fails++, LONGEST_RETRY_MS)
    }
    busy = false
    plan(next)
  }

  /** One that answered before gets a moment: a laptop that wakes up, say. */
  const isNews = () =>
    answered ? Date.now() - failingFrom >= HICCUP_MS : !account.mayBeClosed

  async function connect(): Promise<void> {
    await account.connect()
    // Taken back while it was on its way: opening the feed now would leave it
    // open for good.
    if (stopped) return
    connected = true
    account.onConnected?.()
    if (!account.listen) return
    try {
      stopListening = account.listen(hear)
    } catch {
      // This connector has no feed.
      feed = 'none'
    }
  }

  async function read(): Promise<void> {
    const waiting = account.known().filter(rests)
    // Nobody sends updates here, and nothing of ours waits for one.
    if (feed === 'none' && answered && !placed && waiting.length === 0) return

    placed = false
    const asked = Date.now()
    const missed = since
    since = null
    const orders = await ask(answered ? [] : undefined, missed)
    if (stopped || !orders) return
    let lost = answered ? notIn(waiting, orders) : []
    if (lost.length > 0) {
      const pairs = [...new Set(lost.map((order) => order.pair))]
      orders.push(...((await ask(pairs, missed)) ?? []))
      if (stopped) return
      lost = notIn(lost, orders)
    }
    const moved = takeOver(orders, missed)

    const caughtUp = answered && missed !== null && (moved || feed === 'up')
    if (caughtUp || fails > 0) account.onCaughtUp?.()
    answered = true

    // What closed can take a moment to be on the list of what closed.
    if (feed === 'up' && lost.length > 0 && looks < LOOKS) {
      looks += 1
      missedSince(missed)
    }
    if (feed !== 'up') missedSince(lost.length > 0 ? missed : asked)

    if (feed === 'down') {
      if (!isHiccup() && !isOffline()) tell('unheard')
    } else tell('fine')
  }

  /** Null from a venue that keeps no orders. */
  async function ask(
    pairs: Array<string> | undefined,
    missed: number | null,
  ): Promise<Array<NormalizedOrderUpdate> | null> {
    try {
      const { open, history } = ((await account.list(pairs)) ?? {}) as {
        open?: Array<NormalizedOrderUpdate>
        history?: Array<NormalizedOrderUpdate>
      }
      if (!open && !history) {
        mute = true
        return null
      }
      return [...(history ?? []), ...(open ?? [])].filter((o) => o.orderId)
    } catch (error) {
      missedSince(missed)
      throw error
    }
  }

  /** Whether any of it was new. */
  function takeOver(
    orders: Array<NormalizedOrderUpdate>,
    missed: number | null,
  ): boolean {
    const known = new Map<string, KnownOrder>(
      account.known().map((order) => [order.orderId, order]),
    )
    let moved = false
    // What was bought first is what a later sale is measured against.
    for (const order of orders.sort((a, b) => a.ts - b.ts)) {
      const have = known.get(order.orderId)
      if (have && isOlder(order, have)) continue
      const unheard =
        have !== undefined ||
        (missed !== null && order.ts >= missed - CLOCKS_MS)
      const more = unheard && filled(order) > (have ? filled(have) : 0)
      if (more || have?.status !== order.status) moved = true
      known.set(order.orderId, order)
      account.show(order)
      // Only what nobody heard. The history of earlier days comes along here
      // too, and it was counted on the day it happened, or never seen. Some
      // venues only date an order by when it was placed: then it closed just
      // now, because a limit may stop somebody early but never late.
      if (more && missed !== null) {
        account.count?.(order, order.ts >= missed ? order.ts : Date.now())
      }
    }
    return moved
  }

  /** Back online: whatever is waiting for its turn has it now. */
  const now = () => {
    if (timer && (fails > 0 || feed === 'down')) void step()
  }
  if (typeof window !== 'undefined') window.addEventListener('online', now)
  void step()

  return {
    look: () => {
      if (!connected || feed === 'up' || mute) return
      placed = true
      if (!busy) plan(PLACED_MS)
    },
    stop: () => {
      stopped = true
      plan(null)
      stopListening()
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', now)
      }
      if (said !== 'fine') tell('gone')
    },
  }
}
