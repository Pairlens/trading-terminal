// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Host side of the plugin sandbox: spawns the sandbox worker, evaluates the
 * plugin module inside it, and exposes a `PluginInstance`-shaped proxy whose
 * execute/subscribe/initialize/destroy calls travel over postMessage.
 *
 * The worker is created inline from a Blob (`?worker&inline`) so it inherits
 * the document CSP — see sandbox-worker.ts for the isolation rationale.
 */
import { validateManifest } from '@pairlens/shared/plugin-manifest-schema'
import { REMOTE_UI_LIMITS } from '@pairlens/plugin-ui/schema'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system'

import type {
  HostToWorkerMessage,
  SandboxLoadPolicy,
  WorkerToHostMessage,
} from './protocol'
import type { RemotePanelContext } from '@pairlens/plugin-ui/schema'

/**
 * Lazily import the inlined worker constructor. Kept out of module top-level
 * so the SSR pass never evaluates Vite's `?worker&inline` transform — plugins
 * only ever load in the browser. Vite bundles the worker + its imports and
 * inlines it as a Blob URL, so the worker inherits the document CSP.
 */
async function getSandboxWorkerCtor(): Promise<
  new (options?: WorkerOptions) => Worker
> {
  const mod = await import('./sandbox-worker?worker&inline')
  return mod.default
}

const LOAD_TIMEOUT_MS = 15_000
const CALL_TIMEOUT_MS = 120_000
const DESTROY_TIMEOUT_MS = 5_000

// ── Remote UI channel ───────────────────────────────────────────────

export type SandboxUiFault = {
  kind: 'mount-error' | 'unresponsive' | 'terminated'
  message: string
}

/** One mounted panel, as the host's renderer drives it. */
export type SandboxUiMount = {
  setContext: (context: RemotePanelContext) => void
  invoke: (callbackId: string, args: Array<unknown>) => void
  unmount: () => void
}

/**
 * The host's handle on a sandboxed plugin's panels. Hangs off the instance
 * as `remoteUi` (an own property, so it survives the manager's spreads) and
 * is only ever built here, host-side: nothing in the worker can set it.
 */
export type SandboxRemoteUi = {
  /** Panel ids the plugin's runtime says it renders. */
  panels: ReadonlyArray<string>
  /** The worker loaded with the code-loading locks in place. */
  hardened: boolean
  mount: (
    panelId: string,
    context: RemotePanelContext,
    handlers: {
      /** A raw message from the plugin. Untrusted: validate before use. */
      onMessage: (message: unknown) => void
      onFault: (fault: SandboxUiFault) => void
    },
  ) => SandboxUiMount
}

/** The remote UI handle of an installed plugin, when it has one. */
export function getRemoteUi(plugin: unknown): SandboxRemoteUi | null {
  if (typeof plugin !== 'object' || plugin === null) return null
  const ui = (plugin as { remoteUi?: unknown }).remoteUi
  return ui && typeof ui === 'object' ? (ui as SandboxRemoteUi) : null
}

const PANEL_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/

export type SandboxedModule = {
  manifest: PluginManifest
  /** PluginFactory-compatible: returns the worker-backed instance. */
  factory: (manifest: PluginManifest) => PluginInstance
  /** Terminate the worker without installing (e.g. trust says main realm). */
  dispose: () => void
}

type Pending = {
  resolve: (value: unknown) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

type SandboxedInstance = PluginInstance & { remoteUi?: SandboxRemoteUi }

/** One worker running the plugin. Once terminated it never comes back. */
type SandboxSession = {
  manifest: PluginManifest
  instance: SandboxedInstance
  isTerminated: () => boolean
  dispose: () => void
}

/**
 * Evaluate a plugin module inside a sandbox worker.
 *
 * Resolves once the worker has imported the module, validated its manifest,
 * and armed the network allowlist. Rejects on load errors or timeout (the
 * worker is terminated in that case).
 *
 * The instance outlives its worker. Deactivating a plugin destroys it, which
 * terminates the worker, and activating it again calls `initialize` on the
 * same instance: that is what saving a plugin's settings and switching it off
 * and on both do. So `initialize` starts a new worker when the last one is
 * gone, from the same verified module text and under the same policy.
 */
export async function loadPluginInSandbox(
  moduleText: string,
  expected?: { id: string; version: string },
  policy?: SandboxLoadPolicy,
): Promise<SandboxedModule> {
  const first = await startSandbox(moduleText, expected, policy)
  const declared = JSON.stringify(first.manifest)
  let current = first
  let restarting: Promise<void> | null = null

  const restart = async (): Promise<void> => {
    const next = await startSandbox(moduleText, expected, policy)
    // The user approved the manifest of the first load. A module that builds
    // its manifest at run time must not come back asking for something else.
    if (JSON.stringify(next.manifest) !== declared) {
      next.dispose()
      throw new Error('The plugin changed its manifest between loads')
    }
    current = next
  }

  const instance: SandboxedInstance = {
    manifest: first.manifest,
    status: 'installed',
    config: {},
    initialize: async (config) => {
      if (current.isTerminated()) {
        restarting ??= restart().finally(() => {
          restarting = null
        })
        await restarting
      }
      await current.instance.initialize?.(config)
    },
    execute: (params) => current.instance.execute(params),
    subscribe: (params, callback) => {
      if (!current.instance.subscribe) {
        throw new Error('Plugin sandbox does not support subscriptions')
      }
      return current.instance.subscribe(params, callback)
    },
    destroy: async () => {
      // A worker still starting would otherwise outlive the deactivation.
      await restarting?.catch(() => {})
      await current.instance.destroy?.()
    },
    // No getContributedComponents / executeCommand / getStatusBarComponent /
    // getSettingsComponent: React UI contributions require main-realm code
    // (full trust). Panels declared `render: 'remote'` come through
    // `remoteUi` instead.
  }

  const firstUi = first.instance.remoteUi
  if (firstUi) {
    instance.remoteUi = {
      panels: firstUi.panels,
      hardened: firstUi.hardened,
      mount: (panelId, context, handlers) =>
        (current.instance.remoteUi ?? firstUi).mount(
          panelId,
          context,
          handlers,
        ),
    }
  }

  return {
    manifest: first.manifest,
    factory: () => instance,
    dispose: () => current.dispose(),
  }
}

async function startSandbox(
  moduleText: string,
  expected?: { id: string; version: string },
  policy?: SandboxLoadPolicy,
): Promise<SandboxSession> {
  const SandboxWorker = await getSandboxWorkerCtor()
  return new Promise((resolve, reject) => {
    const worker: Worker = new SandboxWorker({
      name: expected ? `plugin-sandbox:${expected.id}` : 'plugin-sandbox',
    })

    let settledLoad = false
    let destroyed = false
    let nextCallId = 1
    let nextSubId = 1
    const pending = new Map<number, Pending>()
    const subscribers = new Map<string, (data: unknown) => void>()

    type MountHandlers = {
      onMessage: (message: unknown) => void
      onFault: (fault: SandboxUiFault) => void
    }
    const uiMounts = new Map<string, MountHandlers>()
    let nextMountId = 1
    let heartbeat: ReturnType<typeof setInterval> | null = null
    let pongTimer: ReturnType<typeof setTimeout> | null = null
    let pingNonce = 0

    const send = (msg: HostToWorkerMessage): void => worker.postMessage(msg)

    const faultAllMounts = (fault: SandboxUiFault): void => {
      for (const [, handlers] of uiMounts) handlers.onFault(fault)
    }

    const stopHeartbeat = (): void => {
      if (heartbeat) clearInterval(heartbeat)
      if (pongTimer) clearTimeout(pongTimer)
      heartbeat = null
      pongTimer = null
    }

    // A worker stuck in a loop never answers a ping. Its panels say so
    // instead of freezing on their last frame. The page itself never stalls:
    // the loop is on the worker's thread.
    const startHeartbeat = (): void => {
      if (heartbeat) return
      heartbeat = setInterval(() => {
        if (pongTimer || destroyed) return
        const nonce = ++pingNonce
        pongTimer = setTimeout(() => {
          pongTimer = null
          faultAllMounts({
            kind: 'unresponsive',
            message: 'The plugin stopped responding.',
          })
        }, REMOTE_UI_LIMITS.heartbeatTimeoutMs)
        send({ type: 'ping', nonce })
      }, REMOTE_UI_LIMITS.heartbeatIntervalMs)
    }

    const failAllPending = (reason: string): void => {
      for (const [, p] of pending) {
        clearTimeout(p.timer)
        p.reject(new Error(reason))
      }
      pending.clear()
    }

    const teardown = (reason: string): void => {
      if (destroyed) return
      destroyed = true
      failAllPending(reason)
      subscribers.clear()
      stopHeartbeat()
      faultAllMounts({ kind: 'terminated', message: reason })
      uiMounts.clear()
      worker.terminate()
    }

    const loadTimer = setTimeout(() => {
      if (settledLoad) return
      settledLoad = true
      teardown('Plugin sandbox load timed out')
      reject(new Error('Plugin sandbox load timed out (15s)'))
    }, LOAD_TIMEOUT_MS)

    const call = (
      build: (id: number) => HostToWorkerMessage,
      timeoutMs = CALL_TIMEOUT_MS,
    ): Promise<unknown> => {
      if (destroyed) {
        return Promise.reject(new Error('Plugin sandbox has been terminated'))
      }
      const id = nextCallId++
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          rej(new Error('Plugin sandbox call timed out'))
        }, timeoutMs)
        pending.set(id, { resolve: res, reject: rej, timer })
        send(build(id))
      })
    }

    worker.onmessage = (event: MessageEvent<WorkerToHostMessage>) => {
      const msg = event.data
      switch (msg.type) {
        case 'loaded': {
          if (settledLoad) return
          settledLoad = true
          clearTimeout(loadTimer)

          // Defense in depth: re-validate the manifest host-side.
          const result = validateManifest(msg.manifest)
          if (!result.valid) {
            teardown('Invalid manifest from sandbox')
            reject(
              new Error(
                `Invalid plugin manifest:\n  - ${result.errors.join('\n  - ')}`,
              ),
            )
            return
          }
          const manifest = result.manifest

          if (policy?.hardened && msg.hardened !== true) {
            teardown('Sandbox hardening missing')
            reject(new Error('The plugin sandbox could not be hardened'))
            return
          }

          const uiPanels = Array.isArray(msg.uiPanels)
            ? msg.uiPanels
                .filter(
                  (id): id is string =>
                    typeof id === 'string' && PANEL_ID_PATTERN.test(id),
                )
                .slice(0, 32)
            : []

          const remoteUi: SandboxRemoteUi | null =
            uiPanels.length > 0
              ? {
                  panels: uiPanels,
                  hardened: msg.hardened === true,
                  mount: (panelId, context, handlers) => {
                    if (destroyed) {
                      handlers.onFault({
                        kind: 'terminated',
                        message: 'Plugin sandbox has been terminated',
                      })
                      return {
                        setContext: () => {},
                        invoke: () => {},
                        unmount: () => {},
                      }
                    }
                    const mountId = `m${nextMountId++}`
                    uiMounts.set(mountId, handlers)
                    startHeartbeat()
                    send({ type: 'ui-mount', mountId, panelId, context })
                    return {
                      setContext: (next) => {
                        if (!destroyed && uiMounts.has(mountId)) {
                          send({ type: 'ui-context', mountId, context: next })
                        }
                      },
                      invoke: (callbackId, args) => {
                        if (!destroyed && uiMounts.has(mountId)) {
                          send({ type: 'ui-invoke', mountId, callbackId, args })
                        }
                      },
                      unmount: () => {
                        if (!uiMounts.delete(mountId)) return
                        if (uiMounts.size === 0) stopHeartbeat()
                        if (!destroyed) send({ type: 'ui-unmount', mountId })
                      },
                    }
                  },
                }
              : null

          const instance: SandboxedInstance = {
            manifest,
            status: 'installed',
            config: {},
            initialize: (config) =>
              call((id) => ({ type: 'initialize', id, config })).then(
                () => undefined,
              ),
            execute: (params: PluginExecuteParams) =>
              call((id) => ({ type: 'execute', id, params })),
            subscribe: (params: PluginExecuteParams, callback) => {
              if (destroyed) {
                throw new Error('Plugin sandbox has been terminated')
              }
              const subId = `sub-${nextSubId++}`
              subscribers.set(subId, callback)
              send({ type: 'subscribe', subId, params })
              return () => {
                if (!subscribers.delete(subId)) return
                if (!destroyed) send({ type: 'unsubscribe', subId })
              }
            },
            destroy: async () => {
              if (destroyed) return
              try {
                await call(
                  (id) => ({ type: 'destroy', id }),
                  DESTROY_TIMEOUT_MS,
                )
              } catch {
                // Worker unresponsive — terminate regardless.
              }
              teardown('Plugin destroyed')
            },
          }
          if (remoteUi) instance.remoteUi = remoteUi

          resolve({
            manifest,
            instance,
            isTerminated: () => destroyed,
            dispose: () => teardown('Sandbox disposed'),
          })
          break
        }
        case 'load-error': {
          if (settledLoad) return
          settledLoad = true
          clearTimeout(loadTimer)
          teardown('Plugin failed to load')
          reject(new Error(msg.error))
          break
        }
        case 'result': {
          const p = pending.get(msg.id)
          if (!p) return
          pending.delete(msg.id)
          clearTimeout(p.timer)
          if (msg.ok) p.resolve(msg.value)
          else p.reject(new Error(msg.error))
          break
        }
        case 'stream': {
          subscribers.get(msg.subId)?.(msg.data)
          break
        }
        case 'subscribe-error': {
          console.warn(
            `[plugin-sandbox] subscription ${msg.subId} failed: ${msg.error}`,
          )
          subscribers.delete(msg.subId)
          break
        }
        case 'ui-message': {
          if (typeof msg.mountId !== 'string') return
          uiMounts.get(msg.mountId)?.onMessage(msg.message)
          break
        }
        case 'ui-mount-error': {
          if (typeof msg.mountId !== 'string') return
          uiMounts.get(msg.mountId)?.onFault({
            kind: 'mount-error',
            message: String(msg.error).slice(0, 240),
          })
          break
        }
        case 'pong': {
          if (msg.nonce === pingNonce && pongTimer) {
            clearTimeout(pongTimer)
            pongTimer = null
          }
          break
        }
      }
    }

    worker.onerror = (event: ErrorEvent) => {
      const reason = `Plugin sandbox worker error: ${event.message || 'unknown'}`
      if (!settledLoad) {
        settledLoad = true
        clearTimeout(loadTimer)
        teardown(reason)
        reject(new Error(reason))
        return
      }
      teardown(reason)
    }

    send({ type: 'load', moduleText, expected, policy })
  })
}
