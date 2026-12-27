// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The risk limits and what they count, in a form that can be put together.
 *
 * Every open window sends orders and hears of the same fills, often in the same
 * instant. When each one saved all of this over what the other had saved, a
 * loss went missing, or a lock. So nothing here is replaced: what one window
 * knows is put together with what another knows (`together`), and the answer is
 * the same in every window, whoever is asked first. No window has to wait for
 * another one, which may be asleep.
 *
 * Plain functions: no storage, no React, no clock that is not passed in.
 */
import type { AccountMode } from './loss-meter'
import { printOf } from '@/lib/value-print'

export type BreachAction = 'block_all' | 'block_buys' | 'warn' | 'off'
export type ResetInterval = '4h' | '12h' | 'daily' | 'weekly'

/** What the user sets. A limit of 0 is no limit. */
export type RiskSettings = {
  maxDailyLoss: number
  maxPositionSize: number
  maxDailyTrades: number
  dailyLossAction: BreachAction
  dailyTradesAction: BreachAction
  positionSizeAction: BreachAction
  resetInterval: ResetInterval
}

/** What is read off the rest. Never set by itself. */
export type RiskTotals = {
  /**
   * What closed trades did to the portfolio in this window, in percent. The
   * paper accounts and the real ones are kept apart, because a good day on
   * paper must not cover for a bad one with money.
   */
  pnlByMode: Record<AccountMode, number>
  /** The one of the two the limit goes by: the worst loss, else the best gain. */
  dailyPnl: number
  dailyTradeCount: number
  ordersLocked: boolean
  buyOrdersLocked: boolean
}

export type RiskConfig = RiskSettings & RiskTotals & { windowStart: number }

/** A closed trade, and when it closed. */
type ClosedShare = { percent: number; mode: AccountMode; at: number }

type Lock = 'orders' | 'buys'

/** One stretch between two resets. */
type RiskWindow = {
  /** Which one it is. A later one takes the place of an earlier one. */
  windowNumber: number
  windowStart: number
  /** By the name every window has for the trade, so each counts once. */
  closedTrades: Record<string, ClosedShare>
  /** The sum of the trades up to `until`, which are no longer kept one by one. */
  closedEarlier: Record<AccountMode, number> & { until: number }
  /** How many orders each open window sent. */
  ordersBy: Record<string, number>
  lockedAt: Record<Lock, number>
  unlockedAt: number
}

export type RiskState = RiskSettings &
  RiskTotals &
  RiskWindow & {
    /** When each setting was changed: the newest one counts. */
    changedAt: Partial<Record<keyof RiskSettings, number>>
  }

const SETTINGS: RiskSettings = {
  maxDailyLoss: 0,
  maxPositionSize: 0,
  maxDailyTrades: 0,
  dailyLossAction: 'off',
  dailyTradesAction: 'off',
  positionSizeAction: 'off',
  resetInterval: 'daily',
}

const SETTING_NAMES = Object.keys(SETTINGS) as Array<keyof RiskSettings>

/** Past this many, the older half is kept as a sum. */
const TRADES_KEPT = 1000

export const INTERVAL_MS: Record<ResetInterval, number> = {
  '4h': 4 * 60 * 60 * 1000,
  '12h': 12 * 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
}

function emptyWindow(windowNumber: number, windowStart: number): RiskWindow {
  return {
    windowNumber,
    windowStart,
    closedTrades: {},
    closedEarlier: { live: 0, paper: 0, until: 0 },
    ordersBy: {},
    lockedAt: { orders: 0, buys: 0 },
    unlockedAt: 0,
  }
}

function judged({ live, paper }: Record<AccountMode, number>): number {
  const worst = Math.min(live, paper)
  return worst < 0 ? worst : Math.max(live, paper)
}

function withTotals(
  state: RiskSettings & RiskWindow & Pick<RiskState, 'changedAt'>,
): RiskState {
  const { live, paper } = state.closedEarlier
  const pnlByMode = { live, paper }
  for (const { percent, mode } of Object.values(state.closedTrades)) {
    pnlByMode[mode] += percent
  }
  const { lockedAt, unlockedAt } = state
  return {
    ...state,
    pnlByMode,
    dailyPnl: judged(pnlByMode),
    dailyTradeCount: Object.values(state.ordersBy).reduce((a, b) => a + b, 0),
    ordersLocked: lockedAt.orders > unlockedAt,
    buyOrdersLocked: lockedAt.buys > unlockedAt,
  }
}

export function firstState(now: number): RiskState {
  return withTotals({ ...SETTINGS, changedAt: {}, ...emptyWindow(0, now) })
}

/** Everything but the totals, which every window reads off by itself. */
const KNOWN: Array<keyof RiskState> = [
  ...SETTING_NAMES,
  'changedAt',
  ...(Object.keys(emptyWindow(0, 0)) as Array<keyof RiskWindow>),
]

/** Whether it was saved by a version that puts windows together (0.13). */
export function isMergeable(saved: unknown): saved is RiskState {
  return (
    typeof saved === 'object' &&
    saved !== null &&
    typeof (saved as RiskState).windowNumber === 'number'
  )
}

/**
 * What 0.12 and older saved: the totals alone. The first ones counted money
 * instead of percent. A loss counted that way stays until the window ends, so
 * that updating never forgets one; a gain would hide the next loss.
 */
export function readOlder(saved: Partial<RiskConfig>, now: number): RiskState {
  const settings = { ...SETTINGS }
  const changedAt: RiskState['changedAt'] = {}
  for (const name of SETTING_NAMES) {
    if (saved[name] === undefined) continue
    Object.assign(settings, { [name]: saved[name] })
    changedAt[name] = 1
  }
  const pnl = saved.pnlByMode ?? {
    live: Math.min(0, saved.dailyPnl ?? 0),
    paper: 0,
  }
  return withTotals({
    ...settings,
    changedAt,
    ...emptyWindow(0, saved.windowStart ?? now),
    closedEarlier: { ...pnl, until: 0 },
    ordersBy: saved.dailyTradeCount ? { older: saved.dailyTradeCount } : {},
    lockedAt: {
      orders: saved.ordersLocked ? 1 : 0,
      buys: saved.buyOrdersLocked ? 1 : 0,
    },
  })
}

// ── What can happen ─────────────────────────────────────────────────

/**
 * The state as it is at `now`: when its window has run out, a new one. Every
 * change starts here, or it would go into a window that is over and be
 * forgotten at the next look. That is how a kill switch pressed after a night
 * with the app open used to stop one order and let the second one go.
 */
export function atTime(state: RiskState, now: number): RiskState {
  const length = INTERVAL_MS[state.resetInterval] ?? INTERVAL_MS.daily
  if (now - state.windowStart < length) return state
  return withTotals({ ...state, ...emptyWindow(state.windowNumber + 1, now) })
}

/** Later than everything it answers, also when the clock was turned back. */
const after = (now: number, ...known: Array<number>): number =>
  Math.max(now, ...known.map((at) => at + 1))

export function withSettings(
  state: RiskState,
  patch: Partial<RiskSettings>,
  now: number,
): RiskState {
  const changedAt = { ...state.changedAt }
  for (const name of SETTING_NAMES) {
    if (name in patch) changedAt[name] = after(now, changedAt[name] ?? 0)
  }
  return withTotals({ ...state, ...patch, changedAt })
}

export function withOrder(state: RiskState, sender: string): RiskState {
  const sent = (state.ordersBy[sender] ?? 0) + 1
  return withTotals({
    ...state,
    ordersBy: { ...state.ordersBy, [sender]: sent },
  })
}

export function withClosedTrade(
  state: RiskState,
  name: string,
  trade: ClosedShare,
): RiskState {
  if (name in state.closedTrades) return state
  return withTotals(
    summedUp({
      ...state,
      closedTrades: { ...state.closedTrades, [name]: trade },
    }),
  )
}

export function withLock(
  state: RiskState,
  locks: Array<Lock>,
  now: number,
): RiskState {
  const open = locks.filter((lock) => state.lockedAt[lock] <= state.unlockedAt)
  if (open.length === 0) return state
  const lockedAt = { ...state.lockedAt }
  for (const lock of open) lockedAt[lock] = after(now, state.unlockedAt)
  return withTotals({ ...state, lockedAt })
}

export function withoutLocks(state: RiskState, now: number): RiskState {
  const { orders, buys } = state.lockedAt
  return withTotals({
    ...state,
    unlockedAt: after(now, orders, buys, state.unlockedAt),
  })
}

// ── Two windows ─────────────────────────────────────────────────────

/** The same whichever comes first, and however often it is done. */
export function together(a: RiskState, b: RiskState): RiskState {
  const settings: Partial<Record<keyof RiskSettings, unknown>> = {}
  const changedAt: RiskState['changedAt'] = {}
  for (const name of SETTING_NAMES) {
    const [atA, atB] = [a.changedAt[name] ?? 0, b.changedAt[name] ?? 0]
    const isB = atA === atB ? String(b[name]) > String(a[name]) : atB > atA
    settings[name] = isB ? b[name] : a[name]
    if (Math.max(atA, atB) > 0) changedAt[name] = Math.max(atA, atB)
  }
  const window =
    a.windowNumber === b.windowNumber
      ? sameWindow(a, b)
      : a.windowNumber > b.windowNumber
        ? a
        : b
  return withTotals({
    ...window,
    ...(settings as RiskSettings),
    changedAt,
  })
}

function sameWindow(a: RiskState, b: RiskState): RiskWindow {
  const closedEarlier = longerSum(a.closedEarlier, b.closedEarlier)
  const closedTrades = { ...a.closedTrades }
  for (const [name, trade] of Object.entries(b.closedTrades)) {
    const known = closedTrades[name]
    // Each window measures it by itself, and prices move in between. The
    // worse of the two stands: this is a limit, not the accounts.
    closedTrades[name] = known
      ? {
          ...known,
          percent: Math.min(known.percent, trade.percent),
          at: Math.min(known.at, trade.at),
        }
      : trade
  }
  for (const [name, { at }] of Object.entries(closedTrades)) {
    if (at <= closedEarlier.until) delete closedTrades[name]
  }
  const ordersBy = { ...a.ordersBy }
  for (const [sender, sent] of Object.entries(b.ordersBy)) {
    ordersBy[sender] = Math.max(ordersBy[sender] ?? 0, sent)
  }
  return {
    windowNumber: a.windowNumber,
    windowStart: Math.min(a.windowStart, b.windowStart),
    ...summedUp({ closedTrades, closedEarlier }),
    ordersBy,
    lockedAt: {
      orders: Math.max(a.lockedAt.orders, b.lockedAt.orders),
      buys: Math.max(a.lockedAt.buys, b.lockedAt.buys),
    },
    unlockedAt: Math.max(a.unlockedAt, b.unlockedAt),
  }
}

type Sum = RiskWindow['closedEarlier']

function longerSum(a: Sum, b: Sum): Sum {
  if (a.until !== b.until) return a.until > b.until ? a : b
  // The same trades, added in another order: the last digit can differ.
  return {
    live: Math.min(a.live, b.live),
    paper: Math.min(a.paper, b.paper),
    until: a.until,
  }
}

/** Whether two windows have nothing to tell each other. */
export function knowTheSame(a: RiskState, b: RiskState): boolean {
  return KNOWN.every((name) => printOf(a[name]) === printOf(b[name]))
}

/** Thousands of trades in one window become a sum and the newest ones. */
function summedUp<T extends Pick<RiskWindow, 'closedTrades' | 'closedEarlier'>>(
  state: T,
): T {
  const trades = Object.entries(state.closedTrades)
  if (trades.length <= TRADES_KEPT) return state
  trades.sort(([, a], [, b]) => a.at - b.at)
  const until = trades[trades.length - TRADES_KEPT / 2][1].at
  const closedEarlier = { ...state.closedEarlier, until }
  for (const [, { percent, mode, at }] of trades) {
    if (at <= until) closedEarlier[mode] += percent
  }
  return {
    ...state,
    closedEarlier,
    closedTrades: Object.fromEntries(
      trades.filter(([, trade]) => trade.at > until),
    ),
  }
}
