// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * SyncCoordinator — debounced write-through sync from localStorage to App Server.
 *
 * Tier 1 (preferences): batched into a single PUT /api/user/config with
 * per-key timestamps for last-write-wins merge.
 *
 * Tier 2 (conversations with the assistant): one debounced PUT.
 *
 * Everything somebody made is neither: boards and workspaces, drawings and
 * indicators, workflows, alerts and watchlists. See ./account-copy. They are
 * compared with the account's copy whenever this device changes one, starts,
 * or is looked at again after a while.
 *
 * All reads remain local — sync is a background side-effect.
 *
 * What does not get through is done again (see ./try-again), and what the
 * account has not taken yet is written down (see ./unsent), so that closing
 * the app in between loses nothing.
 *
 * What may leave the machine at all is the user's call: every key is routed to
 * a domain (see ./sync-domains) and every domain has a switch (see
 * ./sync-preferences). A key whose domain is off is neither pushed nor
 * hydrated — but its local clock is still stamped, so re-enabling merges
 * newest-wins instead of letting a stale server copy overwrite live work.
 */

import {
  ASSISTANT_CONVERSATIONS_KEY,
  domainForSyncKey,
  isBlocked,
  isTier1,
  localKeysForDomain,
} from './sync-domains'
import {
  enabledSyncDomains,
  subscribeCloudSyncPreferences,
} from './sync-preferences'
import { emitHydrate, onWrite } from './sync-channel'
import { noteChangedHere, settle } from './account-copy'
import { automationCopy } from './automation'
import { boardsCopy, isBoard } from './boards'
import { chartMarksCopy } from './chart-marks'
import { OutOfReach, TryAgain, outOfReach } from './try-again'
import {
  noteSent,
  noteUnsent,
  onUnsent,
  sendFor,
  sendPlugin,
  unsentPlugins,
  unsentSettings,
} from './unsent'
import { watchlistsCopy } from './watchlists'
import type { AccountCopy } from './account-copy'
import type { Items } from './two-sides'
import type { SyncDomainId } from './sync-domains'
import type { PluginLedgerEntry } from '@/lib/plugins/plugin-ledger'
import { handleUnauthorized } from '@/lib/api'
import { appServerFetch } from '@/lib/app-server-fetch'
import { APP_SERVER_CREDENTIALS } from '@/lib/auth-client'
import { getInstallableEntries, getLedger } from '@/lib/plugins/plugin-ledger'
import { stripSecretConfig } from '@/lib/plugins/plugin-secret-fields'
import {
  MEMORY_KEY,
  mergeMemory,
  readMemory,
} from '@/lib/assistant-memory/memory'

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error'

const TIER1_DEBOUNCE_MS = 1500
const TIER2_DEBOUNCE_MS = 800
/** Reads before it writes, so it waits for somebody to be done dragging. */
const SETTLE_DEBOUNCE_MS = 2000
/** Two devices that are both open: how old the answer may be on coming back. */
const SETTLE_AGAIN_MS = 5 * 60_000
const SETTLE_TIMEOUT_MS = 30_000
const TS_PREFIX = 'pairlens:sync-ts:'

/**
 * Record when this device changed a key, whether or not it is sent.
 *
 * This is what makes switching a domain back on non-destructive: the merge is
 * `remote.updatedAt > localTs`, so a value edited while sync was off needs a
 * fresh local stamp or the server's older copy wins and eats it.
 */
function stampLocalWrite(key: string, at: number): void {
  try {
    localStorage.setItem(`${TS_PREFIX}${key}`, String(at))
  } catch {
    // Ignore storage errors
  }
}

function readLocalValue(key: string): unknown {
  try {
    const raw = localStorage.getItem(`pairlens:${key}`)
    if (raw === null) return undefined
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

// ── Status bus ───────────────────────────────────────────────────────
//
// Module-level, not per-instance, and deliberately so: coordinators are
// disposable. PairlensProvider's plugin effect re-runs on its own deps, its
// cleanup calls `destroy()`, and the replacement is constructed on the next
// render — an observer bound to the instance it found at subscribe time would
// keep listening to the dead one and show 'Syncing…' for the rest of the
// session. The status is a property of "syncing", not of any one object.

let currentStatus: SyncStatus = 'idle'
const statusListeners = new Set<() => void>()

/** The live transport status. `'idle'` with no coordinator running. */
export function currentSyncStatus(): SyncStatus {
  return currentStatus
}

/** Observe status changes across coordinator replacements. */
export function onSyncStatusChange(listener: () => void): () => void {
  statusListeners.add(listener)
  return () => {
    statusListeners.delete(listener)
  }
}

function publishStatus(status: SyncStatus): void {
  if (status === currentStatus) return
  currentStatus = status
  for (const listener of [...statusListeners]) listener()
}

// ── Merging conversations ─────────────────────────────────────────────

type SyncedItem = { id: string; updatedAt?: number } & Record<string, unknown>

/**
 * Per-item last-write-wins merge. Items present on only one side are
 * kept; when both sides have an item, the newer updatedAt wins (items
 * without updatedAt keep the local copy). localAhead reports whether the
 * merge differs from the remote set, i.e. a push is needed to converge.
 */
function mergeCollections(
  local: Array<SyncedItem>,
  remote: Array<SyncedItem>,
): { merged: Array<SyncedItem>; localAhead: boolean } {
  const byId = new Map<string, SyncedItem>()
  for (const item of remote) {
    if (typeof item?.id === 'string') byId.set(item.id, item)
  }
  let localAhead = false
  for (const item of local) {
    if (typeof item?.id !== 'string') continue
    const existing = byId.get(item.id)
    if (!existing) {
      byId.set(item.id, item)
      localAhead = true
      continue
    }
    const localTs = typeof item.updatedAt === 'number' ? item.updatedAt : 1
    const remoteTs =
      typeof existing.updatedAt === 'number' ? existing.updatedAt : 0
    if (localTs > remoteTs) {
      byId.set(item.id, item)
      localAhead = true
    }
  }
  return { merged: [...byId.values()], localAhead }
}

// ── Assistant conversations ──────────────────────────────────────────
//
// The one collection whose items are not already whole in a single key: the
// index lists the threads and each thread's messages sit under a key of
// their own, so the payload is assembled here rather than read straight off
// the bus. The store publishes only the index, which is the signal that
// something changed, not the thing that gets sent.

const ASSISTANT_INDEX_KEY = 'pairlens:assistant.conversations'
const ASSISTANT_THREAD_PREFIX = 'pairlens:assistant.thread.'

/**
 * How many threads ride to the account, newest first. A cap rather than
 * everything, because this is one PUT: fifty long threads is tens of
 * megabytes and the older half is not what anyone came back for. The docs
 * state the number.
 */
const SYNC_MAX_CONVERSATIONS = 25

/** Per-thread ceiling. A single runaway thread cannot eat the payload. */
const SYNC_MAX_THREAD_CHARS = 250_000

/** Whole-payload ceiling, checked as threads are added. */
const SYNC_MAX_PAYLOAD_CHARS = 4_000_000

type AssistantMeta = {
  id: string
  title: string | null
  createdAt: number
  updatedAt: number
  messageCount?: number
}

type AssistantIndex = { activeId: string | null; items: Array<AssistantMeta> }

function readAssistantIndex(): AssistantIndex {
  try {
    const raw = localStorage.getItem(ASSISTANT_INDEX_KEY)
    if (!raw) return { activeId: null, items: [] }
    const parsed = JSON.parse(raw) as Partial<AssistantIndex>
    return {
      activeId: typeof parsed.activeId === 'string' ? parsed.activeId : null,
      items: Array.isArray(parsed.items) ? parsed.items : [],
    }
  } catch {
    return { activeId: null, items: [] }
  }
}

function readAssistantThread(id: string): Array<unknown> {
  try {
    const raw = localStorage.getItem(`${ASSISTANT_THREAD_PREFIX}${id}`)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Drop whole messages off the FRONT of a thread until it fits. Oldest
 * first, and never the last one: a thread that syncs as an empty array
 * would read on the other device as a conversation someone cleared.
 */
function trimForSync(messages: Array<unknown>): Array<unknown> {
  let out = messages
  while (out.length > 1 && JSON.stringify(out).length > SYNC_MAX_THREAD_CHARS) {
    out = out.slice(1)
  }
  return out
}

/** The bulk body: the newest threads, whole, inside the size budget. */
function buildAssistantPayload(): Array<SyncedItem> {
  const { items } = readAssistantIndex()
  const newestFirst = [...items].sort((a, b) => b.updatedAt - a.updatedAt)
  const out: Array<SyncedItem> = []
  let budget = SYNC_MAX_PAYLOAD_CHARS

  for (const meta of newestFirst.slice(0, SYNC_MAX_CONVERSATIONS)) {
    if (typeof meta?.id !== 'string') continue
    const messages = trimForSync(readAssistantThread(meta.id))
    // An empty thread has nothing to restore and would only occupy a row
    // on the other device.
    if (messages.length === 0) continue
    const conversation = {
      id: meta.id,
      title: typeof meta.title === 'string' ? meta.title : null,
      createdAt: typeof meta.createdAt === 'number' ? meta.createdAt : 0,
      updatedAt: typeof meta.updatedAt === 'number' ? meta.updatedAt : 0,
      messages,
    }
    const cost = JSON.stringify(conversation).length
    if (cost > budget) break
    budget -= cost
    out.push(conversation)
  }
  return out
}

/**
 * Write a merged set back to the two local tiers and report the index, so
 * the caller can decide whether the local side still has more to send.
 */
function writeAssistantMerge(merged: Array<SyncedItem>): void {
  const index = readAssistantIndex()
  const known = new Map(index.items.map((meta) => [meta.id, meta]))

  for (const row of merged) {
    if (typeof row?.id !== 'string') continue
    const messages = Array.isArray(row.messages) ? row.messages : []
    const existing = known.get(row.id)
    const updatedAt = typeof row.updatedAt === 'number' ? row.updatedAt : 0
    // Only rewrite a thread the remote side actually won. Rewriting one
    // this device is ahead on would undo work that has not been pushed.
    if (!existing || updatedAt > existing.updatedAt) {
      try {
        localStorage.setItem(
          `${ASSISTANT_THREAD_PREFIX}${row.id}`,
          JSON.stringify(messages),
        )
      } catch {
        // Out of room locally: keep the index honest by skipping the meta
        // too, so a row never points at a thread that was not written.
        continue
      }
    }
    known.set(row.id, {
      id: row.id,
      title: typeof row.title === 'string' ? row.title : null,
      createdAt: typeof row.createdAt === 'number' ? row.createdAt : updatedAt,
      updatedAt: Math.max(updatedAt, existing?.updatedAt ?? 0),
      messageCount:
        existing && existing.updatedAt >= updatedAt
          ? existing.messageCount
          : messages.length,
    })
  }

  const items = [...known.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  try {
    localStorage.setItem(
      ASSISTANT_INDEX_KEY,
      JSON.stringify({ version: 1, activeId: index.activeId, items }),
    )
  } catch {
    // The index is what the list reads; if it cannot be written there is
    // nothing useful left to do here.
  }
}

// ── What is compared with the account ─────────────────────────────────

const COPIES: ReadonlyArray<AccountCopy> = [
  boardsCopy,
  chartMarksCopy,
  automationCopy,
  watchlistsCopy,
]

const copyOf = (key: string): AccountCopy | undefined =>
  COPIES.find((copy) => copy.owns(key))

/** Whether a version before the comparing one synced this device. */
function hasSyncedBefore(): boolean {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(TS_PREFIX) && isTier1(key.slice(TS_PREFIX.length))) {
      return true
    }
  }
  return false
}

/** One setting, and the moment somebody changed it. */
type Change = { value: unknown; at: number }

/** A no that would be the same tomorrow: too big, or not what is expected. */
const isRefusal = (status: number): boolean =>
  status === 400 || status === 413 || status === 422

export type SyncCoordinatorOptions = {
  /**
   * Boards somebody arranged on this device that gave way to the account's.
   * `putBack` makes them the newest again, here and in the account.
   */
  onBoardsReplaced?: (putBack: () => void) => void
  /** How long the first wait is after something did not get through. */
  tryAgainMs?: number
}

/**
 * The live coordinator, for surfaces that need its status without a prop
 * chain (the Cloud Sync settings section). Null in standalone builds, where
 * no coordinator is ever constructed.
 */
let activeCoordinator: SyncCoordinator | null = null

export function getSyncCoordinator(): SyncCoordinator | null {
  return activeCoordinator
}

export class SyncCoordinator {
  private appServerUrl: string
  private getToken: () => Promise<string | null>
  private userId: string | null = null
  private tier1Dirty = new Map<string, Change>()
  private tier1Timer: ReturnType<typeof setTimeout> | null = null
  private tier2Timers = new Map<string, ReturnType<typeof setTimeout>>()
  private unsubWrite: (() => void) | null = null
  private unsubPreferences: (() => void) | null = null
  private unsubUnsent: (() => void) | null = null
  private again: TryAgain
  private enabledDomains: Set<SyncDomainId>
  private options: SyncCoordinatorOptions
  private settleTimers = new Map<AccountCopy, ReturnType<typeof setTimeout>>()
  private settledAt = new Map<AccountCopy, number>()
  private syncedBefore = false

  constructor(
    appServerUrl: string,
    getToken: () => Promise<string | null>,
    options: SyncCoordinatorOptions = {},
  ) {
    this.options = options
    this.appServerUrl = appServerUrl.replace(/\/+$/, '')
    this.getToken = getToken
    this.enabledDomains = enabledSyncDomains()
    this.again = new TryAgain({ firstMs: options.tryAgainMs })

    // Listen to all writes from usePersistedState
    this.unsubWrite = onWrite((key, value) => {
      this.markDirty(key, value)
    })

    // A domain switched off must stop pushing in *every* window, so the cancel
    // half runs on both edges. The resume half only runs on the window that
    // made the change, so N windows don't pull and push the same payload.
    this.unsubPreferences = subscribeCloudSyncPreferences((source) => {
      this.applyDomainFlags(source === 'write')
    })

    // A plugin switched on or off sends itself. Here it is only done again.
    this.unsubUnsent = onUnsent(() => {
      if (!this.userId) return
      this.tryLater(
        'plugins',
        this.sendPlugins,
        new OutOfReach('a plugin that was switched'),
      )
    })

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onLookedAt)
      window.addEventListener('focus', this.onLookedAt)
    }

    activeCoordinator = this
  }

  /** Called when session state changes. Triggers pull-and-merge on login. */
  async setSession(userId: string | null): Promise<void> {
    if (userId !== this.userId) this.forgetQueue()
    this.userId = userId
    sendFor(userId)
    if (!userId) return
    // Asked before the preferences below arrive and leave their stamps.
    this.syncedBefore = hasSyncedBefore()
    // The board on the screen is what somebody is waiting for, so it does not
    // queue behind the rest.
    const settled = this.settleAll(COPIES)
    // Paused means paused in both directions: with nothing that could hydrate,
    // the GET would pull the whole preferences blob down only for
    // applyRemoteEntries to discard every entry.
    if (this.canHydratePreferences()) await this.pullAndMerge()
    this.queueUnsent()
    // Opt-in, so unlike the rest this one only runs once the user has actually
    // said yes.
    if (this.enabledDomains.has('assistant')) {
      await this.pullAssistantConversations()
    }
    await settled
  }

  /** What was left over from before: closed too soon, or no way through. */
  private queueUnsent(): void {
    for (const { key, at } of unsentSettings()) {
      if (this.tier1Dirty.has(key)) continue
      const domain = domainForSyncKey(key)
      // Switched off, it waits: switching it on sends everything.
      if (domain && !this.enabledDomains.has(domain)) continue
      const value = isTier1(key) ? readLocalValue(key) : undefined
      if (value === undefined) {
        noteSent(key)
        continue
      }
      this.tier1Dirty.set(key, { value, at })
      this.scheduleTier1Flush()
    }
    if (unsentPlugins().length > 0) void this.sendPlugins()
  }

  /** Somebody else is signing in: nothing queued here is theirs. */
  private forgetQueue(): void {
    this.tier1Dirty.clear()
    if (this.tier1Timer) clearTimeout(this.tier1Timer)
    this.tier1Timer = null
    for (const timer of this.tier2Timers.values()) clearTimeout(timer)
    this.tier2Timers.clear()
    for (const timer of this.settleTimers.values()) clearTimeout(timer)
    this.settleTimers.clear()
    this.again.clear()
  }

  /**
   * Whether `GET /api/sync/preferences` could hydrate anything right now.
   * Mirrors the domain gate in {@link applyRemoteEntries}: those are the only
   * domains a tier-1 key ever routes to.
   */
  private canHydratePreferences(): boolean {
    return (
      this.enabledDomains.has('preferences') ||
      this.enabledDomains.has('charts') ||
      this.enabledDomains.has('assistant')
    )
  }

  /** Mark a key as dirty — schedule sync. */
  markDirty(key: string, value: unknown): void {
    if (isBlocked(key)) return
    const copy = copyOf(key)
    if (copy) {
      // Also signed out or switched off: it says which side is newer later on.
      if (copy === boardsCopy) noteChangedHere(key)
      this.scheduleSettle(copy)
      return
    }
    if (!this.userId) return

    const at = Date.now()
    // Also when nothing leaves: this device did change the value, and the
    // stamp is what makes it win the merge when sync comes back on.
    if (isTier1(key)) stampLocalWrite(key, at)

    const domain = domainForSyncKey(key)
    if (domain && !this.enabledDomains.has(domain)) return

    if (isTier1(key)) {
      noteUnsent(key, at)
      this.tier1Dirty.set(key, { value, at })
      this.scheduleTier1Flush()
    } else {
      this.scheduleTier2Flush(key)
    }
  }

  destroy(): void {
    this.unsubWrite?.()
    this.unsubPreferences?.()
    this.unsubUnsent?.()
    this.forgetQueue()
    this.again.stop()
    this.userId = null
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onLookedAt)
      window.removeEventListener('focus', this.onLookedAt)
    }
    if (activeCoordinator === this) {
      activeCoordinator = null
      // Nothing is transporting anything any more; a lingering 'syncing' would
      // be a lie until the replacement happens to set it again.
      publishStatus('idle')
    }
  }

  // ── Per-domain gating ────────────────────────────────────────────

  /**
   * React to a change in the cloud-sync switches: stop what a newly-disabled
   * domain still had queued, and (only in the window that flipped the switch)
   * reconcile a newly-enabled one.
   */
  private applyDomainFlags(allowResume: boolean): void {
    const next = enabledSyncDomains()
    const previous = this.enabledDomains
    this.enabledDomains = next
    for (const id of previous) {
      if (!next.has(id)) this.cancelDomain(id)
    }
    if (!allowResume) return
    // Resumed together, not one at a time: the master switch turns every
    // domain back on at once, and `preferences` and `charts` share a single
    // GET — resuming them independently fires the same request twice.
    const resumed = [...next].filter((id) => !previous.has(id))
    if (resumed.length > 0) void this.resumeDomains(resumed)
  }

  /**
   * Drop everything queued for a domain. The debounces are 1.5s / 0.8s, so a
   * write from a moment ago would otherwise escape after the switch is off.
   * A request already in flight cannot be recalled — the settings copy says so.
   */
  private cancelDomain(id: SyncDomainId): void {
    for (const key of [...this.tier1Dirty.keys()]) {
      if (domainForSyncKey(key) === id) this.tier1Dirty.delete(key)
    }
    if (this.tier1Dirty.size === 0 && this.tier1Timer) {
      clearTimeout(this.tier1Timer)
      this.tier1Timer = null
    }
    for (const [key, timer] of [...this.tier2Timers]) {
      if (domainForSyncKey(key) === id) {
        clearTimeout(timer)
        this.tier2Timers.delete(key)
      }
    }
    for (const [copy, timer] of [...this.settleTimers]) {
      if (copy.domain !== id) continue
      clearTimeout(timer)
      this.settleTimers.delete(copy)
    }
  }

  // ── What is compared with the account ───────────────────────────

  private scheduleSettle(copy: AccountCopy): void {
    if (!this.userId || !this.enabledDomains.has(copy.domain)) return
    clearTimeout(this.settleTimers.get(copy))
    this.settleTimers.set(
      copy,
      setTimeout(() => {
        this.settleTimers.delete(copy)
        void this.settleAll([copy])
      }, SETTLE_DEBOUNCE_MS),
    )
  }

  /** Never rejects: what went wrong is the status. */
  private async settleAll(copies: ReadonlyArray<AccountCopy>): Promise<void> {
    const userId = this.userId
    const due = copies.filter(({ domain }) => this.enabledDomains.has(domain))
    if (!userId || due.length === 0) return
    this.setStatus('syncing')
    const results = await Promise.allSettled(
      due.map(async (copy) => {
        this.again.done(copy.name)
        this.settledAt.set(copy, Date.now())
        const lost = await settle(copy, {
          userId,
          syncedBefore: this.syncedBefore,
          allowed: () =>
            this.userId === userId && this.enabledDomains.has(copy.domain),
          fetch: (path, init) =>
            this.fetch(path, {
              ...init,
              signal: AbortSignal.timeout(SETTLE_TIMEOUT_MS),
            }),
        })
        if (copy === boardsCopy) this.sayReplaced(userId, lost)
      }),
    )
    let failed = false
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') return
      failed = true
      const copy = due[index]
      this.tryLater(copy.name, () => this.settleAll([copy]), result.reason)
    })
    this.setStatus(failed ? 'error' : 'synced')
  }

  private sayReplaced(userId: string, lost: Items): void {
    const boards = Object.fromEntries(
      Object.entries(lost).filter(([name]) => isBoard(name)),
    )
    const names = Object.keys(boards)
    if (names.length === 0) return
    this.options.onBoardsReplaced?.(() => {
      if (!boardsCopy.writeHere(boards, userId)) return
      for (const name of names) this.markDirty(name, boards[name])
    })
  }

  /** Back in this window, maybe from another device. */
  private onLookedAt = (): void => {
    if (document.visibilityState !== 'visible') return
    const now = Date.now()
    const due = COPIES.filter(
      (copy) => now - (this.settledAt.get(copy) ?? now) > SETTLE_AGAIN_MS,
    )
    if (due.length > 0) void this.settleAll(due)
  }

  /**
   * Re-enabling merges: nothing is discarded on either side, newest change
   * wins. Same rule as login, so there is one mental model — and turning a
   * switch back on can never destroy work on either device.
   *
   * `plugins` has no timestamp on either side, so it re-uploads the local
   * ledger (see {@link resumePluginStates}). `trades` converges on its next
   * read or write; there is nothing local to reconcile.
   */
  private async resumeDomains(ids: Array<SyncDomainId>): Promise<void> {
    if (!this.userId) return

    // Pull first: where the server is ahead, applyRemoteEntries rewrites
    // localStorage, so the pushes below re-send the winning value — a no-op
    // rather than a clobber. One GET covers every tier-1 domain.
    if (
      ids.includes('preferences') ||
      ids.includes('charts') ||
      ids.includes('assistant')
    ) {
      await this.pullAndMerge()
    }
    await this.settleAll(COPIES.filter(({ domain }) => ids.includes(domain)))
    if (ids.includes('plugins')) await this.resumePluginStates()
    // Turning this one on is the whole feature: pull what the account has,
    // merge, and push whatever this device was holding.
    if (ids.includes('assistant')) {
      await this.pullAssistantConversations()
      this.scheduleTier2Flush(ASSISTANT_CONVERSATIONS_KEY)
    }

    for (const id of ids) {
      // Handled above, or nothing local to send.
      if (id === 'plugins' || id === 'trades') continue
      for (const key of localKeysForDomain(id)) {
        // The conversations went above, as one collection.
        if (key === ASSISTANT_CONVERSATIONS_KEY) continue
        // Settled above, in both directions.
        if (copyOf(key)) continue
        const value = readLocalValue(key)
        if (value === undefined) continue
        this.markDirty(key, value)
      }
    }
  }

  /**
   * Re-upload every installed plugin's enable state and config.
   *
   * Plugin state is the one domain that cannot do newest-wins: neither side
   * carries a timestamp. While the switch was off `api.setPluginState`
   * resolved as a no-op, so the server row froze at whatever it last held
   * while the local ledger kept recording every toggle — and the boot merge
   * in `pairlens-provider` assigns the server's `enabled`/`config` over the
   * ledger unconditionally. Without this push, re-enabling the switch would
   * quietly resurrect a connector the user had turned off on the next start.
   *
   * So this device wins, which is the same rule the ledger already states:
   * it is the device source of truth for what is installed. The cost is that
   * a plugin toggled on another device while this one was paused is
   * overwritten — unavoidable without a timestamp, and the smaller surprise.
   *
   * Tombstoned (uninstalled) entries are left alone: boot skips them, so the
   * stale server row is inert, and pushing `enabled: false` for them would
   * write rows for plugins this device no longer has.
   */
  private async resumePluginStates(): Promise<void> {
    // `resumeDomains` awaits two network round trips before it gets here, and
    // the user can switch the domain back off during them. Every sibling
    // resume path re-reads the live snapshot; this one bulk-PUTs over a raw
    // `this.fetch`, so it has to check for itself.
    if (!this.enabledDomains.has('plugins')) return
    for (const { pluginId } of getInstallableEntries()) {
      noteUnsent(`plugin:${pluginId}`)
    }
    await this.sendPlugins()
  }

  /** Sends how the ledger has the plugins the account has not heard of. */
  private sendPlugins = async (): Promise<void> => {
    if (!this.userId || !this.enabledDomains.has('plugins')) return
    this.again.done('plugins')
    const ledger = getLedger()
    const waiting = unsentPlugins().flatMap((pluginId) => {
      const entry = ledger[pluginId] as PluginLedgerEntry | undefined
      if (entry && !entry.tombstoned) return [entry]
      // Uninstalled since. The account's copy is deleted where that happens.
      noteSent(`plugin:${pluginId}`)
      return []
    })
    if (waiting.length === 0) return
    this.setStatus('syncing')
    const results = await Promise.allSettled(
      waiting.map((entry) =>
        sendPlugin(entry.pluginId, () => this.putPlugin(entry)),
      ),
    )
    const errors = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason as unknown] : [],
    )
    const away = errors.find((error) => error instanceof OutOfReach)
    this.tryLater('plugins', this.sendPlugins, away)
    this.setStatus(errors.length > 0 ? 'error' : 'synced')
  }

  private async putPlugin(entry: PluginLedgerEntry): Promise<void> {
    const { pluginId, enabled, config } = entry
    const response = await this.fetch(
      `/api/plugins/${encodeURIComponent(pluginId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          pluginId,
          enabled,
          // The ledger holds no secrets, but an entry written by an older
          // build may until its migration runs. Never upload one.
          config: stripSecretConfig(pluginId, config),
        }),
      },
    )
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
  }

  // ── Tier 1: batched preferences ──────────────────────────────────

  private scheduleTier1Flush(): void {
    if (this.tier1Timer) clearTimeout(this.tier1Timer)
    this.tier1Timer = setTimeout(() => {
      this.tier1Timer = null
      void this.flushTier1()
    }, TIER1_DEBOUNCE_MS)
  }

  private flushTier1 = async (): Promise<void> => {
    const { userId } = this
    if (this.tier1Dirty.size === 0 || !userId) return
    const changes = new Map(this.tier1Dirty)
    this.tier1Dirty.clear()
    this.again.done('settings')
    this.setStatus('syncing')
    try {
      const taken = await this.sendSettings(changes)
      this.setStatus(taken ? 'synced' : 'error')
    } catch (error) {
      this.setStatus('error')
      if (!(error instanceof OutOfReach) || this.userId !== userId) return
      for (const [key, change] of changes) {
        const domain = domainForSyncKey(key)
        if (domain && !this.enabledDomains.has(domain)) continue
        // Changed again meanwhile: that one is newer.
        if (!this.tier1Dirty.has(key)) this.tier1Dirty.set(key, change)
      }
      this.tryLater('settings', this.flushTier1, error)
    }
  }

  /**
   * False when the account took only a part. One setting it will never take,
   * a list that grew too long, must not keep the others from getting there, so
   * a refused bundle is sent again one by one and only the culprit stays here.
   */
  private async sendSettings(changes: Map<string, Change>): Promise<boolean> {
    const entries = Object.fromEntries(
      [...changes].map(([key, { value, at }]) => [
        key,
        { value, updatedAt: at },
      ]),
    )
    const response = await this.fetch('/api/sync/preferences', {
      method: 'PUT',
      body: JSON.stringify({ entries }),
    })
    if (isRefusal(response.status)) {
      const [first, ...rest] = [...changes]
      if (rest.length === 0) {
        console.warn(`[sync] The account does not take '${first[0]}'`)
        noteSent(first[0], first[1].at)
        return false
      }
      for (const change of changes) await this.sendSettings(new Map([change]))
      return false
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const answer = (await response.json()) as {
      entries: Record<string, { value: unknown; updatedAt: number }>
    }
    for (const [key, { at }] of changes) noteSent(key, at)
    // Apply any server-wins back to localStorage
    this.applyRemoteEntries(answer.entries)
    return true
  }

  // ── Tier 2: conversations with the assistant ─────────────────────

  private scheduleTier2Flush(key: string): void {
    const existing = this.tier2Timers.get(key)
    if (existing) clearTimeout(existing)
    this.tier2Timers.set(
      key,
      setTimeout(() => {
        this.tier2Timers.delete(key)
        void this.flushTier2(key)
      }, TIER2_DEBOUNCE_MS),
    )
  }

  private async flushTier2(key: string): Promise<void> {
    // Unknown tier 2 key: skip.
    if (key !== ASSISTANT_CONVERSATIONS_KEY) return
    if (!this.userId || !this.enabledDomains.has('assistant')) return

    this.again.done(key)
    try {
      this.setStatus('syncing')
      // The store only publishes its index. The messages are read here, so the
      // payload is whole however the write was triggered.
      const res = await this.fetch('/api/assistant/conversations', {
        method: 'PUT',
        body: JSON.stringify({ conversations: buildAssistantPayload() }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      this.setStatus('synced')
    } catch (error) {
      this.setStatus('error')
      this.tryLater(key, () => this.flushTier2(key), error)
    }
  }

  // ── Pull and merge on login ──────────────────────────────────────

  private pullAndMerge = async (): Promise<void> => {
    if (!this.userId || !this.canHydratePreferences()) return
    this.again.done('read settings')
    try {
      this.setStatus('syncing')
      const res = await this.fetch('/api/sync/preferences', { method: 'GET' })
      if (!res.ok) {
        this.setStatus('error')
        return
      }
      const data = (await res.json()) as {
        entries: Record<string, { value: unknown; updatedAt: number }>
      }
      this.applyRemoteEntries(data.entries)
      this.setStatus('synced')
    } catch (error) {
      this.setStatus('error')
      this.tryLater('read settings', this.pullAndMerge, error)
    }
  }

  private applyRemoteEntries(
    entries: Record<string, { value: unknown; updatedAt: number }>,
  ): void {
    for (const [key, remote] of Object.entries(entries)) {
      // Download is gated as hard as upload. This endpoint only ever received
      // tier-1 preference keys from this app, so anything else in the response
      // is a server writing a slot no client offered it — and the blocklist is
      // named explicitly because that is the list this gate exists for: a
      // pinned publisher key (arbitrary code execution), the terminal-lock
      // switch, a credential slot. Both checks stay, so neither one silently
      // becomes the only thing holding the line.
      if (isBlocked(key) || !isTier1(key)) continue

      // A domain that is off doesn't hydrate either: the remote copy goes
      // stale rather than reaching back into this device. An unroutable key
      // has no switch that could permit it, so it never lands.
      const domain = domainForSyncKey(key)
      if (!domain || !this.enabledDomains.has(domain)) continue

      const localTsStr = localStorage.getItem(`${TS_PREFIX}${key}`)
      const localTs = localTsStr ? parseInt(localTsStr, 10) : 0

      if (remote.updatedAt > localTs) {
        noteSent(key)
        // Newest wins, except for a list that two devices both add to: there
        // the newest copy would take out what the other one had just kept.
        const local = key === MEMORY_KEY ? readLocalValue(key) : undefined
        const value =
          local === undefined ? remote.value : mergeMemory(local, remote.value)
        try {
          localStorage.setItem(`pairlens:${key}`, JSON.stringify(value))
          localStorage.setItem(`${TS_PREFIX}${key}`, String(remote.updatedAt))
        } catch {
          // Ignore storage errors
        }
        emitHydrate(key, value)
        if (
          local !== undefined &&
          JSON.stringify(value) !== JSON.stringify(readMemory(remote.value))
        )
          this.markDirty(key, value)
      }
    }
  }

  // ── Conversations with the assistant ────────────────────────────
  //
  // One deleted here comes back when another device still has it: only the
  // newest ones are sent, so one that is missing there says nothing.

  /**
   * Pull the account's threads and merge them per conversation.
   *
   * Nothing is deleted locally: a thread the server has never seen stays,
   * and one the server has that this device does not is added. That is the
   * right asymmetry for an opt-in domain, where the common case is a device
   * turning sync on with threads of its own already in hand.
   */
  private pullAssistantConversations = async (): Promise<void> => {
    if (!this.userId || !this.enabledDomains.has('assistant')) return
    this.again.done('read conversations')
    try {
      const res = await this.fetch('/api/assistant/conversations', {
        method: 'GET',
      })
      // A server that predates this route answers 404. Local threads are
      // untouched and the switch simply has nothing to talk to yet.
      if (!res.ok) return
      const data = (await res.json()) as { conversations?: Array<SyncedItem> }
      const remote = Array.isArray(data.conversations) ? data.conversations : []

      const { merged, localAhead } = mergeCollections(
        buildAssistantPayload(),
        remote,
      )
      writeAssistantMerge(merged)
      emitHydrate(ASSISTANT_CONVERSATIONS_KEY, merged)
      if (localAhead) this.scheduleTier2Flush(ASSISTANT_CONVERSATIONS_KEY)
    } catch (error) {
      // Offline / server unavailable — local threads remain authoritative
      this.tryLater(
        'read conversations',
        this.pullAssistantConversations,
        error,
      )
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────

  /** Only what could not be asked is asked again. A no stays a no. */
  private tryLater(
    name: string,
    job: () => Promise<void>,
    error: unknown,
  ): void {
    if (!this.userId || !(error instanceof OutOfReach)) return
    this.again.later(name, job, error)
  }

  /** Throws `OutOfReach` when there is no answer to go by. */
  private async fetch(path: string, init: RequestInit): Promise<Response> {
    const token = await this.getToken()
    // Somebody is signed in, or nothing would be sent. So either their session
    // just ended, and the queue goes with it in a moment, or the server could
    // not say, which is what being offline looks like from here.
    if (!token) throw new OutOfReach('no session to send it with')
    // Bearer, not a cookie header: browsers silently drop a manually-set
    // `cookie` (forbidden header name), and real cookies don't survive the
    // cross-origin setups we ship (desktop webview / dev → hosted API).
    const headers = {
      'content-type': 'application/json',
      Authorization: `Bearer ${token}`,
    }
    let response: Response
    try {
      response = await appServerFetch(`${this.appServerUrl}${path}`, {
        ...init,
        headers,
        credentials: APP_SERVER_CREDENTIALS,
      })
    } catch (error) {
      throw new OutOfReach(error instanceof Error ? error.message : 'offline')
    }
    const away = outOfReach(response)
    if (away) throw away
    // Auth rejected mid-sync → sign out so the user can re-authenticate.
    if (response.status === 401) handleUnauthorized()
    return response
  }

  /** One part going through does not make up for another that waits. */
  private setStatus(status: SyncStatus): void {
    publishStatus(status === 'synced' && this.again.waiting ? 'error' : status)
  }
}
