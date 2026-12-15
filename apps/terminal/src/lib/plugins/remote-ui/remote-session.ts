// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One mounted plugin panel, host side: owns the tree, enforces the budgets,
 * and decides which of the plugin's requests reach the terminal.
 *
 * Budgets (from `REMOTE_UI_LIMITS`), each fatal for the panel when crossed:
 * - commits: a token bucket, `commitsPerSecond` sustained with a burst of
 *   `commitBurst`. The worker runtime paces itself well under this, so only
 *   a plugin that bypasses the runtime ever meets it.
 * - bytes: one commit may not serialize past `maxCommitBytes`.
 * - shape: node count, depth and text length, enforced by `RemoteTree`.
 *
 * Intents (open a pair, open a link, show a toast) need a user action in the
 * same panel within `intentGestureWindowMs`, and at most
 * `maxIntentsPerMinute` get through. A plugin cannot navigate the terminal
 * or pop dialogs on its own schedule.
 */
import {
  REMOTE_UI_LIMITS,
  checkIntent,
  sanitizeCallbackArgs,
} from '@pairlens/plugin-ui/schema'
import { RemoteTree, RemoteTreeError } from './remote-tree'
import type {
  RemoteIntent,
  RemotePanelContext,
} from '@pairlens/plugin-ui/schema'

import type {
  SandboxRemoteUi,
  SandboxUiMount,
} from '../sandbox/sandboxed-plugin'

export type RemotePanelStatus =
  | { state: 'loading' }
  | { state: 'ready' }
  | { state: 'faulted'; reason: RemotePanelFaultReason; detail: string }

export type RemotePanelFaultReason =
  | 'invalid'
  | 'too-busy'
  | 'too-large'
  | 'unresponsive'
  | 'crashed'
  | 'stopped'

export type RemotePanelSnapshot = {
  status: RemotePanelStatus
  tree: RemoteTree
  /** Changes whenever the tree or the status does. */
  version: number
}

type Clock = () => number

export type RemotePanelSessionOptions = {
  ui: SandboxRemoteUi
  panelId: string
  context: RemotePanelContext
  /** Called for an intent that passed the gesture and rate checks. */
  onIntent: (intent: RemoteIntent) => void
  /** Called when the panel reports a render error (it keeps running). */
  onPluginError?: (message: string) => void
  now?: Clock
}

/** Token bucket for commit pacing. */
class CommitBudget {
  private tokens: number = REMOTE_UI_LIMITS.commitBurst
  private last: number

  constructor(private readonly now: Clock) {
    this.last = now()
  }

  take(): boolean {
    const now = this.now()
    const refill =
      ((now - this.last) / 1000) * REMOTE_UI_LIMITS.commitsPerSecond
    this.tokens = Math.min(REMOTE_UI_LIMITS.commitBurst, this.tokens + refill)
    this.last = now
    if (this.tokens < 1) return false
    this.tokens -= 1
    return true
  }
}

/** Serialized size, without trusting the payload to stringify cheaply. */
function commitBytes(records: unknown): number {
  try {
    return JSON.stringify(records).length
  } catch {
    return Number.POSITIVE_INFINITY
  }
}

export class RemotePanelSession {
  private tree = new RemoteTree()
  private status: RemotePanelStatus = { state: 'loading' }
  private version = 0
  private readonly listeners = new Set<() => void>()
  private mount: SandboxUiMount | null = null
  private budget: CommitBudget
  private lastGestureAt = Number.NEGATIVE_INFINITY
  private intentTimes: Array<number> = []
  private snapshot: RemotePanelSnapshot
  private context: RemotePanelContext
  private readonly now: Clock

  constructor(private readonly options: RemotePanelSessionOptions) {
    this.now = options.now ?? (() => performance.now())
    this.budget = new CommitBudget(this.now)
    this.context = options.context
    this.snapshot = this.makeSnapshot()
  }

  // ── React glue (useSyncExternalStore) ─────────────────────────────

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): RemotePanelSnapshot => this.snapshot

  private makeSnapshot(): RemotePanelSnapshot {
    return { status: this.status, tree: this.tree, version: this.version }
  }

  private emit(): void {
    this.version++
    this.snapshot = this.makeSnapshot()
    for (const listener of this.listeners) listener()
  }

  // ── Lifecycle ─────────────────────────────────────────────────────

  start(): void {
    if (this.mount) return
    this.tree = new RemoteTree()
    this.budget = new CommitBudget(this.now)
    this.status = { state: 'loading' }
    this.emit()
    this.mount = this.options.ui.mount(this.options.panelId, this.context, {
      onMessage: (message) => this.receive(message),
      onFault: (fault) =>
        this.fault(
          fault.kind === 'unresponsive' ? 'unresponsive' : 'crashed',
          fault.message,
        ),
    })
  }

  stop(): void {
    this.mount?.unmount()
    this.mount = null
  }

  /** Stop, then mount again from an empty tree. */
  retry(): void {
    this.stop()
    this.start()
  }

  setContext(context: RemotePanelContext): void {
    this.context = context
    if (this.status.state !== 'faulted') this.mount?.setContext(context)
  }

  /**
   * Forward a user action on one of our components to the plugin. Counts as
   * the gesture that lets the plugin's next intent through.
   */
  invoke(callbackId: string, args: Array<unknown>): void {
    if (!this.mount || this.status.state === 'faulted') return
    this.lastGestureAt = this.now()
    this.mount.invoke(callbackId, sanitizeCallbackArgs(args))
  }

  // ── Inbound ───────────────────────────────────────────────────────

  private receive(message: unknown): void {
    if (this.status.state === 'faulted') return
    if (typeof message !== 'object' || message === null) {
      this.fault(
        'invalid',
        'The panel sent a message the terminal does not understand.',
      )
      return
    }
    const msg = message as {
      kind?: unknown
      records?: unknown
      intent?: unknown
      message?: unknown
    }
    switch (msg.kind) {
      case 'mutate':
        this.commit(msg.records)
        return
      case 'intent':
        this.intent(msg.intent)
        return
      case 'error':
        this.options.onPluginError?.(String(msg.message).slice(0, 240))
        return
      default:
        this.fault(
          'invalid',
          'The panel sent a message the terminal does not understand.',
        )
    }
  }

  private commit(records: unknown): void {
    if (!this.budget.take()) {
      this.fault(
        'too-busy',
        'The panel redrew more often than the terminal allows.',
      )
      return
    }
    if (commitBytes(records) > REMOTE_UI_LIMITS.maxCommitBytes) {
      this.fault(
        'too-large',
        'The panel sent more data in one update than the terminal allows.',
      )
      return
    }
    try {
      this.tree.apply(records)
    } catch (err) {
      this.fault(
        'invalid',
        err instanceof RemoteTreeError
          ? err.message
          : 'The panel sent an invalid update.',
      )
      return
    }
    if (this.status.state === 'loading') this.status = { state: 'ready' }
    this.emit()
  }

  private intent(raw: unknown): void {
    const intent = checkIntent(raw)
    if (!intent) return
    const now = this.now()
    if (now - this.lastGestureAt > REMOTE_UI_LIMITS.intentGestureWindowMs)
      return
    this.intentTimes = this.intentTimes.filter((t) => now - t < 60_000)
    if (this.intentTimes.length >= REMOTE_UI_LIMITS.maxIntentsPerMinute) return
    this.intentTimes.push(now)
    // One gesture, one intent: a press cannot fan out into several actions.
    this.lastGestureAt = Number.NEGATIVE_INFINITY
    this.options.onIntent(intent)
  }

  private fault(reason: RemotePanelFaultReason, detail: string): void {
    if (this.status.state === 'faulted') return
    this.status = { state: 'faulted', reason, detail }
    this.stop()
    this.emit()
  }
}
