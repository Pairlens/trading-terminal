// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Live state for each bot: what it holds, what it has done, and why.
 *
 * Split from `bots-store` on purpose. The runtime touches this on every bar
 * close, and definitions must not be rewritten (and re-broadcast to every
 * window) just because a status dot changed.
 *
 * Broadcast across windows but never to the cloud. Only the leader window runs
 * bots, so it is the only one that says how they are doing: it tells the others
 * of every change, and once more when a window opens and asks. The others show
 * what they hear. When somebody resets a bot there, they ask the leader to
 * forget it, because their copy is older than its own: saving it would take a
 * trailing stop back to where it was a while ago.
 *
 * `SYNC_KEY` is deliberately absent from the sync coordinator's tier-2
 * table, which skips keys it doesn't know: a run log is a record of what THIS
 * computer did, and merging two machines' ledgers for the same bot would
 * produce a history that never happened.
 */
import { create } from 'zustand'

import type {
  BotEvent,
  BotGuardState,
  BotPosition,
  BotStatus,
} from '@pairlens/bot-engine/types'
import { emitWrite, onHydrate } from '@/lib/sync/sync-channel'

const STORAGE_KEY = 'pairlens:bot-runs'
const SYNC_KEY = 'bot-runs'
/** What a window asks of the one that runs the bots. */
const ASK_KEY = 'bot-runs-ask'
type Ask = 'how are they' | { forget: string }

/** Keep the log useful without letting it grow unbounded in localStorage. */
const MAX_EVENTS_PER_BOT = 200
const MAX_TRADES_PER_BOT = 500

/** One completed round trip a bot actually took (paper or live). */
export type BotTrade = {
  id: string
  direction: 'long' | 'short'
  entryTs: number
  entryPrice: number
  exitTs: number | null
  exitPrice: number | null
  quantity: number
  /** Net of fees, quote currency. Null while the trade is still open. */
  pnl: number | null
  pnlPercent: number | null
  /** Why it closed — mirrors the backtester's `exitReason`. */
  exitReason: string | null
  mode: 'paper' | 'live'
}

/** Everything the runtime knows about one bot right now. */
export type BotRunState = {
  botId: string
  status: BotStatus
  /** Set when status is 'error' or 'halted' — shown on the card. */
  statusDetail?: string
  position: BotPosition | null
  /** Mark-to-market of the open position, quote currency. */
  unrealizedPnl: number
  /** Closed-trade P&L since the bot was created, quote currency. */
  realizedPnl: number
  guards: BotGuardState
  trades: Array<BotTrade>
  events: Array<BotEvent>
  /** Close time of the last bar the bot evaluated. */
  lastBarTs: number | null
  /** Last price the runtime saw, for unrealized marks in the UI. */
  lastPrice: number | null
  startedAt: number | null
}

export function emptyRunState(botId: string): BotRunState {
  return {
    botId,
    status: 'stopped',
    position: null,
    unrealizedPnl: 0,
    realizedPnl: 0,
    guards: {
      realizedToday: 0,
      dayStartEquity: 0,
      tradesToday: 0,
      consecutiveLosses: 0,
      lastLossBarIndex: null,
    },
    trades: [],
    events: [],
    lastBarTs: null,
    lastPrice: null,
    startedAt: null,
  }
}

type RunMap = Record<string, BotRunState>

/**
 * A run that was live when its window died is not live now. Whatever the venue
 * is holding, nobody is managing it until the user looks, so a run that was
 * saved never reads as running.
 */
function stopped(runs: RunMap): RunMap {
  return Object.fromEntries(
    Object.entries(runs).map(([botId, run]) => [
      botId,
      ['running', 'warming-up', 'waiting-unlock'].includes(run.status)
        ? { ...run, status: 'stopped', statusDetail: undefined }
        : run,
    ]),
  )
}

function readSaved(): RunMap {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return saved as RunMap
    }
  } catch {
    // Ignore corrupted data — a lost log must never block the page
  }
  return {}
}

function store(runs: RunMap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(runs))
  } catch {
    // Ignore quota errors
  }
}

function without(runs: RunMap, botId: string): RunMap {
  const { [botId]: _, ...others } = runs
  return others
}

type BotRunsStore = {
  runs: RunMap
  loaded: boolean
  load: () => void
  /** Read-or-create; never returns undefined so callers don't branch. */
  getRun: (botId: string) => BotRunState
  /**
   * Merge a partial update. `persist: false` for high-frequency marks (price
   * ticks) so localStorage isn't written on every candle.
   */
  patchRun: (
    botId: string,
    patch: Partial<BotRunState>,
    options?: { persist?: boolean },
  ) => void
  appendEvent: (botId: string, event: BotEvent) => void
  appendTrade: (botId: string, trade: BotTrade) => void
  /** Close the newest open trade of a bot. */
  closeTrade: (
    botId: string,
    patch: Pick<
      BotTrade,
      'exitTs' | 'exitPrice' | 'pnl' | 'pnlPercent' | 'exitReason'
    >,
  ) => void
  /** Wipe one bot's history — used by "reset" and on bot deletion. */
  resetRun: (botId: string) => void
  /**
   * This window runs the bots from now on. What ran in the one before it does
   * not run any more until the runtime starts it here.
   */
  takeOver: () => void
  /** The window that runs the bots said how they are doing. */
  hear: (value: unknown) => void
  /** Another window asks something of the one that runs the bots. */
  answer: (ask: unknown) => void
}

/**
 * One window's copy. `tell` and `ask` reach the other windows. Only a test
 * makes a second one.
 */
export function createBotRunsStore({
  tell,
  ask,
}: {
  tell: (runs: RunMap) => void
  ask: (what: Ask) => void
}) {
  /** Whether this window runs the bots. */
  let runsThem = false

  return create<BotRunsStore>((set, get) => {
    function saveToStorage(runs: RunMap) {
      store(runs)
      tell(runs)
    }

    return {
      runs: {},
      loaded: false,

      load() {
        if (get().loaded) return
        set({ runs: stopped(readSaved()), loaded: true })
        ask('how are they')
      },

      getRun(botId) {
        return get().runs[botId] ?? emptyRunState(botId)
      },

      patchRun(botId, patch, options) {
        const current = get().runs[botId] ?? emptyRunState(botId)
        const next = { ...get().runs, [botId]: { ...current, ...patch } }
        set({ runs: next })
        if (options?.persist !== false) saveToStorage(next)
      },

      appendEvent(botId, event) {
        const current = get().runs[botId] ?? emptyRunState(botId)
        const events = [event, ...current.events].slice(0, MAX_EVENTS_PER_BOT)
        const next = { ...get().runs, [botId]: { ...current, events } }
        set({ runs: next })
        saveToStorage(next)
      },

      appendTrade(botId, trade) {
        const current = get().runs[botId] ?? emptyRunState(botId)
        const trades = [trade, ...current.trades].slice(0, MAX_TRADES_PER_BOT)
        const next = { ...get().runs, [botId]: { ...current, trades } }
        set({ runs: next })
        saveToStorage(next)
      },

      closeTrade(botId, patch) {
        const current = get().runs[botId]
        if (!current) return
        const index = current.trades.findIndex((trade) => trade.exitTs === null)
        if (index === -1) return
        const trades = current.trades.slice()
        trades[index] = { ...trades[index], ...patch }
        const realizedPnl = current.realizedPnl + (patch.pnl ?? 0)
        const next = {
          ...get().runs,
          [botId]: { ...current, trades, realizedPnl },
        }
        set({ runs: next })
        saveToStorage(next)
      },

      resetRun(botId) {
        const next = without(get().runs, botId)
        set({ runs: next })
        if (runsThem) {
          saveToStorage(next)
          return
        }
        // Nobody may be running them yet, so what is saved forgets it here.
        store(without(readSaved(), botId))
        ask({ forget: botId })
      },

      takeOver() {
        get().load()
        runsThem = true
        const next = stopped(get().runs)
        set({ runs: next })
        saveToStorage(next)
      },

      hear(value) {
        if (runsThem || !value || typeof value !== 'object') return
        set({ runs: value as RunMap, loaded: true })
      },

      answer(what) {
        if (!runsThem) return
        if (what === 'how are they') tell(get().runs)
        else get().resetRun((what as { forget: string }).forget)
      },
    }
  })
}

export const useBotRunsStore = createBotRunsStore({
  tell: (runs) => emitWrite(SYNC_KEY, runs),
  ask: (what) => emitWrite(ASK_KEY, what),
})

onHydrate((key, value) => {
  if (key === SYNC_KEY) useBotRunsStore.getState().hear(value)
  if (key === ASK_KEY) useBotRunsStore.getState().answer(value)
})
