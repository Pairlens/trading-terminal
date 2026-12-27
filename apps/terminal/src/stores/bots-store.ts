// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bot definitions — the configured deployments of strategy scripts to markets.
 *
 * This store holds intent, not runtime state: whether the user wants a bot on,
 * not whether it is currently running. Live status lives in `bot-runs-store`,
 * which is deliberately separate so a status tick from the runtime never
 * rewrites (and re-syncs) the definition list.
 *
 * Loaded in every window so the editor works anywhere, but only the leader
 * window's runtime acts on it — see `lib/bots/bot-runtime.ts`.
 *
 * Every window can change a bot, and so can the runtime when it stops one. A
 * window that saved its whole list over the others' could switch a bot back on
 * that had just been stopped. So what another window says is put together with
 * what this one knows, bot by bot: the newest change counts, and whether it is
 * on is kept apart from the rest (`together`).
 */
import { create } from 'zustand'

import type {
  BotDefinition,
  BotGuardConfig,
  BotMode,
  BotSizing,
} from '@pairlens/bot-engine/types'
import { emitWrite, onHydrate } from '@/lib/sync/sync-channel'
import { printOf } from '@/lib/value-print'

const STORAGE_KEY = 'pairlens:bots'
const SYNC_KEY = 'bots'

export type { BotDefinition, BotGuardConfig, BotMode, BotSizing }

/** A new bot is paper, unarmed, and unguarded until the user says otherwise. */
export const DEFAULT_SIZING: BotSizing = { kind: 'percent-equity', value: 0.1 }

/**
 * Guards ship empty. Inventing limits on the user's behalf would be worse
 * than none: they'd read as "protected" without the user having chosen any of
 * the numbers. The create flow prompts for them instead.
 */
export const DEFAULT_GUARDS: BotGuardConfig = {}

function loadFromStorage(): Array<BotDefinition> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
  } catch {
    // Ignore corrupted data
  }
  return []
}

/** Later than what it answers, also when the clock was turned back. */
const after = (known: number): number => Math.max(Date.now(), known + 1)

const switched = (bot: BotDefinition, enabled: boolean): BotDefinition => ({
  ...bot,
  enabled,
  switchedAt: after(bot.switchedAt ?? 0),
})

/**
 * A live bot never resumes by itself across an app restart.
 *
 * Coming back to a terminal that quietly started routing real orders while you
 * were reading the release notes is the kind of surprise this feature cannot
 * afford. Paper bots resume freely — nothing is at stake.
 *
 * Only for a restart, or when the window that ran the bots is gone. A second
 * window reads the same bots while the first one runs them, and hears of every
 * change there. When it did this to those too, a live bot armed in one window
 * never ran in the other, and the next change switched it off for both.
 */
function waitForRearm(bot: BotDefinition): BotDefinition {
  if (bot.mode !== 'live' || !bot.enabled) return bot
  return { ...switched(bot, false), needsRearm: true }
}

/** What two windows know of one bot. The same whichever comes first. */
function together(a: BotDefinition, b: BotDefinition): BotDefinition {
  const isB =
    a.updatedAt === b.updatedAt
      ? printOf(b) > printOf(a)
      : b.updatedAt > a.updatedAt
  const [atA, atB] = [a.switchedAt ?? 0, b.switchedAt ?? 0]
  const last = atA > atB ? a : b
  return {
    ...(isB ? b : a),
    // In the same moment off wins. A tab still open on 0.12 or older does not
    // say when, so it can stop a bot of ours but not start one.
    enabled: atA === atB ? a.enabled && b.enabled : last.enabled,
    needsRearm:
      atA === atB ? a.needsRearm || b.needsRearm || undefined : last.needsRearm,
    switchedAt: last.switchedAt,
  }
}

type BotsStore = {
  bots: Array<BotDefinition>
  loaded: boolean
  load: () => void
  createBot: (input: {
    name: string
    scriptId: string
    market: string
    pair: string
    timeframe: string
    params?: Record<string, unknown>
    sizing?: BotSizing
    guards?: BotGuardConfig
  }) => string
  updateBot: (
    id: string,
    patch: Partial<Omit<BotDefinition, 'id' | 'createdAt'>>,
  ) => void
  deleteBot: (id: string) => void
  duplicateBot: (id: string, name: string) => string | null
  /** Turn a bot on or off. Live bots clear `needsRearm` when turned on. */
  setEnabled: (id: string, enabled: boolean) => void
  /**
   * The app has just started, and this window is the one that runs the bots:
   * live ones wait until the user arms them again. Does so once.
   */
  holdAfterRestart: () => void
  /** Panic button: disarm everything at once. */
  stopAll: () => void
  /** Another window changed something, and this is its whole list. */
  hear: (value: unknown) => void
}

/**
 * One window's copy. `tell` hands its list to the other windows. Only a test
 * makes a second one.
 */
export function createBotsStore(tell: (bots: Array<BotDefinition>) => void) {
  /** Whether this window has done what a restart asks for. */
  let held = false
  /** An id is never used twice, so what is deleted here stays deleted. */
  const deleted = new Set<string>()

  return create<BotsStore>((set, get) => {
    function save(bots: Array<BotDefinition>) {
      set({ bots })
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(bots))
      } catch {
        // No room: the other windows still hear of it.
      }
      tell(bots)
    }

    function change(id: string, how: (bot: BotDefinition) => BotDefinition) {
      save(get().bots.map((bot) => (bot.id === id ? how(bot) : bot)))
    }

    return {
      bots: [],
      loaded: false,

      load() {
        if (get().loaded) return
        set({ bots: loadFromStorage(), loaded: true })
      },

      createBot(input) {
        const id = crypto.randomUUID()
        const now = Date.now()
        const bot: BotDefinition = {
          id,
          name: input.name,
          scriptId: input.scriptId,
          params: input.params ?? {},
          market: input.market,
          pair: input.pair.toUpperCase(),
          timeframe: input.timeframe,
          mode: 'paper',
          sizing: input.sizing ?? DEFAULT_SIZING,
          guards: input.guards ?? DEFAULT_GUARDS,
          enabled: false,
          createdAt: now,
          updatedAt: now,
        }
        save([bot, ...get().bots])
        return id
      },

      updateBot: (id, patch) =>
        change(id, (bot) => ({
          ...bot,
          ...patch,
          ...('enabled' in patch || 'needsRearm' in patch
            ? { switchedAt: after(bot.switchedAt ?? 0) }
            : {}),
          updatedAt: after(bot.updatedAt),
        })),

      deleteBot(id) {
        deleted.add(id)
        save(get().bots.filter((bot) => bot.id !== id))
      },

      duplicateBot(id, name) {
        const source = get().bots.find((bot) => bot.id === id)
        if (!source) return null
        const newId = crypto.randomUUID()
        const now = Date.now()
        // A copy is always off and always paper, whatever the original was doing.
        const copy: BotDefinition = {
          ...source,
          id: newId,
          name,
          mode: 'paper',
          enabled: false,
          needsRearm: undefined,
          switchedAt: undefined,
          createdAt: now,
          updatedAt: now,
        }
        save([copy, ...get().bots])
        return newId
      },

      setEnabled: (id, enabled) =>
        change(id, (bot) => ({
          ...switched(bot, enabled),
          needsRearm: enabled ? undefined : bot.needsRearm,
        })),

      holdAfterRestart() {
        if (held) return
        held = true
        const bots = get().bots
        const next = bots.map(waitForRearm)
        if (next.some((bot, i) => bot !== bots[i])) save(next)
      },

      stopAll: () =>
        save(
          get().bots.map((bot) => (bot.enabled ? switched(bot, false) : bot)),
        ),

      hear(value) {
        if (!Array.isArray(value)) return
        const theirs = value as Array<BotDefinition>
        const mine = new Map(get().bots.map((bot) => [bot.id, bot]))
        const bots = theirs
          .filter((bot) => !deleted.has(bot.id))
          .map((bot) => together(mine.get(bot.id) ?? bot, bot))
        // Whoever knew more tells the others.
        if (printOf(bots) !== printOf(theirs)) save(bots)
        else set({ bots })
        set({ loaded: true })
      },
    }
  })
}

export const useBotsStore = createBotsStore((bots) => emitWrite(SYNC_KEY, bots))

onHydrate((key, value) => {
  if (key === SYNC_KEY) useBotsStore.getState().hear(value)
})
