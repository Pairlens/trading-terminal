// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The risk limits, what they count and the locks they set.
 *
 * Every window has one of these and any of them can change it. What another
 * window did is put together with what this one did, never written over it:
 * the rules are in `lib/risk/risk-state.ts`.
 */
import { create } from 'zustand'
import type { AccountMode } from '@/lib/risk/loss-meter'
import type { RiskConfig, RiskSettings, RiskState } from '@/lib/risk/risk-state'
import { track } from '@/lib/analytics-events'
import {
  INTERVAL_MS,
  atTime,
  firstState,
  isMergeable,
  knowTheSame,
  readOlder,
  together,
  withClosedTrade,
  withLock,
  withOrder,
  withSettings,
  withoutLocks,
} from '@/lib/risk/risk-state'
import { emitWrite, onHydrate } from '@/lib/sync/sync-channel'

export { INTERVAL_MS }
export type { RiskConfig }
export type { BreachAction, ResetInterval } from '@/lib/risk/risk-state'

const STORAGE_KEY = 'pairlens:risk-config'
const SYNC_KEY = 'risk-config'

function readSaved(): unknown {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
  } catch {
    return null
  }
}

function loadState(): RiskState {
  const now = Date.now()
  const saved = readSaved()
  if (isMergeable(saved)) return { ...firstState(now), ...saved }
  if (typeof saved !== 'object' || saved === null) return firstState(now)
  return readOlder(saved, now)
}

/** Which limits are reached, and what the user wants to happen then. */
function reached(config: RiskConfig): Array<{
  action: RiskSettings['dailyLossAction']
  warning: string
}> {
  const limits = []
  // Only a net loss: `dailyPnl` is negative then. A large gain locks nothing.
  if (config.maxDailyLoss > 0 && config.dailyPnl <= -config.maxDailyLoss) {
    limits.push({
      action: config.dailyLossAction,
      warning: 'Daily loss limit reached',
    })
  }
  if (
    config.maxDailyTrades > 0 &&
    config.dailyTradeCount >= config.maxDailyTrades
  ) {
    limits.push({
      action: config.dailyTradesAction,
      warning: 'Daily trade limit reached',
    })
  }
  // The size of a position is checked with each order, see `guarded-order.ts`.
  return limits
}

type RiskConfigStore = RiskState & {
  /** Change what the user sets. */
  updateConfig: (patch: Partial<RiskSettings>) => void
  /**
   * What every order does first: read what another window saved, and start a
   * new window when this one has run out.
   */
  catchUp: () => void
  /** One more order went out. */
  incrementTradeCount: () => void
  /** Count a closed trade, in percent of the portfolio. */
  addPnl: (
    percent: number,
    mode: AccountMode,
    trade: string,
    closedAt?: number,
  ) => void
  /** Stop every order until somebody unlocks. */
  lock: () => void
  unlock: () => void
  /**
   * Hold the limits against what was counted and lock what is to be locked.
   * Returns the warnings to show.
   */
  checkAndLock: () => Array<string>
  /** Another window changed something, and this is all it knows. */
  hear: (value: unknown) => void
}

/**
 * One window's copy. `tell` hands everything it knows to the other windows.
 * Only a test makes a second one.
 */
export function createRiskConfigStore(tell: (state: RiskState) => void) {
  const loaded = loadState()
  const kept = Object.keys(loaded) as Array<keyof RiskState>
  // By name for each window, so that two of them never count over each other.
  const windowId = crypto.randomUUID().slice(0, 8)

  return create<RiskConfigStore>((set, get) => {
    function save(state: RiskState) {
      // Only what is known. A function cannot go to another window, and with
      // one in it nothing else arrives there either.
      const known = Object.fromEntries(
        kept.map((name) => [name, state[name]]),
      ) as RiskState
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(known))
      } catch {
        // No room: the other windows still hear of it.
      }
      tell(known)
    }

    function change(how: (state: RiskState, now: number) => RiskState) {
      const now = Date.now()
      const next = how(atTime(get(), now), now)
      if (next === get()) return
      set(next)
      save(next)
    }

    /** What both know. Whoever knew more tells the other one. */
    function meet(theirs: RiskState) {
      const both = together(get(), theirs)
      if (!knowTheSame(both, get())) set(both)
      if (!knowTheSame(both, theirs)) save(both)
    }

    return {
      ...loaded,

      updateConfig: (patch) => {
        for (const setting of Object.keys(patch)) {
          track('risk_setting_changed', { setting })
        }
        change((state, now) => withSettings(state, patch, now))
      },

      catchUp: () => {
        const saved = readSaved()
        if (isMergeable(saved)) meet(saved)
        change((state) => state)
      },

      incrementTradeCount: () => change((state) => withOrder(state, windowId)),

      addPnl: (percent, mode, trade, closedAt) =>
        change((state, now) =>
          withClosedTrade(state, trade, { percent, mode, at: closedAt || now }),
        ),

      lock: () => {
        track('risk_setting_changed', { setting: 'ordersLocked' })
        change((state, now) => withLock(state, ['orders'], now))
      },

      unlock: () => change(withoutLocks),

      checkAndLock: () => {
        const limits = reached(get())
        const actions = limits.map((limit) => limit.action)
        change((state, now) =>
          withLock(
            state,
            [
              ...(actions.includes('block_all') ? ['orders' as const] : []),
              ...(actions.includes('block_buys') ? ['buys' as const] : []),
            ],
            now,
          ),
        )
        return limits
          .filter((limit) => limit.action === 'warn')
          .map((limit) => limit.warning)
      },

      hear: (value) => {
        if (isMergeable(value)) meet(value)
        // A tab still open on 0.12 or older says only the totals. They cannot
        // be told apart from ours, but its lock is one.
        else if ((value as Partial<RiskConfig> | null)?.ordersLocked) {
          change((state, now) => withLock(state, ['orders'], now))
        }
      },
    }
  })
}

export const useRiskConfigStore = createRiskConfigStore((state) =>
  emitWrite(SYNC_KEY, state),
)

onHydrate((key, value) => {
  if (key === SYNC_KEY) useRiskConfigStore.getState().hear(value)
})

/** Panels show a new window when it starts, not at the next order. */
function watchTheClock() {
  const { catchUp } = useRiskConfigStore.getState()
  catchUp()
  const { windowStart, resetInterval } = useRiskConfigStore.getState()
  const left = windowStart + INTERVAL_MS[resetInterval] - Date.now()
  // Looks again within the hour: the interval may change, a computer sleeps.
  setTimeout(watchTheClock, Math.min(Math.max(left, 1000), 60 * 60 * 1000))
}
if (typeof window !== 'undefined') watchTheClock()
