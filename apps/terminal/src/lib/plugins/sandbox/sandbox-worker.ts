// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/// <reference lib="webworker" />
/**
 * Plugin sandbox worker — evaluates one third-party plugin module in an
 * isolated realm and services capability calls over postMessage.
 *
 * Isolation properties:
 * - No DOM, no localStorage/cookies, no Tauri IPC (`__TAURI_INTERNALS__` is
 *   window-only) — the credential store and keychain are unreachable.
 * - The network guard is installed below, before ANY plugin code runs, with an
 *   empty allowlist. Module top-level code therefore gets zero network. After
 *   import, the allowlist is set to the module's own exported (signed)
 *   `manifest.network.hosts`.
 * - This worker is spawned inline from a Blob (`?worker&inline`) so it
 *   inherits the document CSP. That CSP is not what stops remote code: the
 *   desktop policy carries `'strict-dynamic'`, under which a non-parser
 *   `import()` is allowed, and the hosted web terminal sends no CSP at all.
 *   For community code the stop is the hardened load (`code-lock.ts`) plus
 *   the registry's refusal to build a bundle that contains any import.
 * - Remote UI: a module may expose `ui` (from `@pairlens/plugin-ui`), which
 *   renders its panels here and streams Remote DOM mutations to the host.
 *   The host validates every record against the element schema; nothing the
 *   plugin sends is ever rendered as markup or run as code on the page.
 *
 * IMPORTANT: keep this module dependency-light — everything it imports is
 * bundled into the inline worker.
 */
import { REMOTE_UI_PROTOCOL_VERSION } from '@pairlens/plugin-ui/schema'
import { validateManifest } from '@pairlens/shared/plugin-manifest-schema'

import { lockCodeLoading, verifyCodeLock } from './code-lock'
import { installNetworkGuard } from './network-guard'
import { SANDBOX_IMPORT_ERROR_HINT } from './protocol'
import type { MutableAllowlist } from './network-guard'
import type {
  HostToWorkerMessage,
  SandboxLoadPolicy,
  WorkerToHostMessage,
} from './protocol'
import type {
  RemoteMountedPanel,
  RemotePanelsRuntime,
} from '@pairlens/plugin-ui/schema'
import type { PluginManifest } from '@pairlens/shared/plugin-types'

type SandboxPluginInstance = {
  execute: (params: unknown) => Promise<unknown>
  subscribe?: (params: unknown, callback: (data: unknown) => void) => () => void
  initialize?: (config: Record<string, unknown>) => Promise<void>
  destroy?: () => Promise<void>
  ui?: unknown
}

/** Most panels one module's `ui` runtime may declare. */
const MAX_UI_PANELS = 32

// ── Guard first — before any plugin code can possibly run ───────────

const allowlist: MutableAllowlist = { hosts: [] }
installNetworkGuard(globalThis, allowlist)

// ── State ────────────────────────────────────────────────────────────

let instance: SandboxPluginInstance | null = null
let loadStarted = false
const subscriptions = new Map<string, () => void>()
let uiRuntime: RemotePanelsRuntime | null = null
const mounts = new Map<string, RemoteMountedPanel>()

function post(message: WorkerToHostMessage): void {
  self.postMessage(message)
}

/**
 * The module's remote UI runtime, when it exposes a usable one. Anything that
 * does not look exactly like `definePanels()` output is ignored, so the host
 * mounts nothing.
 */
function readUiRuntime(value: unknown): RemotePanelsRuntime | null {
  if (typeof value !== 'object' || value === null) return null
  const ui = value as Partial<RemotePanelsRuntime>
  if (ui.protocol !== REMOTE_UI_PROTOCOL_VERSION) return null
  if (typeof ui.mount !== 'function' || !Array.isArray(ui.panels)) return null
  return ui as RemotePanelsRuntime
}

function errorText(err: unknown): string {
  if (err instanceof Error) {
    // Bare-specifier imports (react, @pairlens/plugin-sdk) fail in workers —
    // give the host a recognizable hint to surface the full-trust requirement.
    if (/failed to (resolve|fetch)|import|specifier/i.test(err.message)) {
      return `${err.message} — ${SANDBOX_IMPORT_ERROR_HINT}`
    }
    return err.message
  }
  return String(err)
}

// ── Module loading ───────────────────────────────────────────────────

async function loadModule(
  moduleText: string,
  expected?: { id: string; version: string },
  policy?: SandboxLoadPolicy,
): Promise<void> {
  if (loadStarted) throw new Error('This sandbox already loaded a module')
  loadStarted = true

  // Hardened: lock every string-to-code path BEFORE the module exists, and
  // refuse to go on if any lock did not take on this runtime.
  let createObjectURL = (blob: Blob) => URL.createObjectURL(blob)
  let hardened = false
  if (policy?.hardened) {
    createObjectURL = lockCodeLoading(globalThis).createObjectURL
    if (!verifyCodeLock(globalThis)) {
      throw new Error(
        'The plugin sandbox could not be hardened on this runtime',
      )
    }
    hardened = true
  }

  const blob = new Blob([moduleText], { type: 'application/javascript' })
  const blobUrl = createObjectURL(blob)
  let mod: {
    manifest?: unknown
    createPlugin?: (manifest: PluginManifest) => SandboxPluginInstance
  }
  try {
    mod = (await import(/* @vite-ignore */ blobUrl)) as typeof mod
  } finally {
    URL.revokeObjectURL(blobUrl)
  }

  if (!mod.manifest || typeof mod.createPlugin !== 'function') {
    throw new Error('Plugin module must export `manifest` and `createPlugin`')
  }

  // JSON-normalize the exported manifest: strips getters/proxies so the hosts
  // we enforce and the manifest we report cannot change after this point.
  const cleanManifest = JSON.parse(JSON.stringify(mod.manifest)) as unknown
  const result = validateManifest(cleanManifest)
  if (!result.valid) {
    throw new Error(
      `Invalid plugin manifest:\n  - ${result.errors.join('\n  - ')}`,
    )
  }
  const manifest = result.manifest

  if (expected) {
    if (manifest.id !== expected.id) {
      throw new Error(
        `Plugin module declares id "${manifest.id}" but "${expected.id}" was expected`,
      )
    }
    if (manifest.version !== expected.version) {
      throw new Error(
        `Plugin module declares version "${manifest.version}" but "${expected.version}" was expected`,
      )
    }
  }

  // Enforce the module's own (signed) network declaration from here on,
  // narrowed to what the user agreed to when the host passes that list.
  const declared = manifest.network?.hosts ?? []
  const consented = policy?.consentedHosts
    ? new Set(policy.consentedHosts.map((h) => h.toLowerCase()))
    : null
  allowlist.hosts = consented
    ? declared.filter((h) => consented.has(h.toLowerCase()))
    : [...declared]

  instance = mod.createPlugin(manifest)
  uiRuntime = readUiRuntime(instance.ui)
  const uiPanels = uiRuntime
    ? uiRuntime.panels
        .filter((p): p is string => typeof p === 'string')
        .slice(0, MAX_UI_PANELS)
    : undefined
  post({ type: 'loaded', manifest, uiPanels, hardened })
}

function unmountAll(): void {
  for (const [, mounted] of mounts) {
    try {
      mounted.unmount()
    } catch {
      // A failing unmount is the plugin's problem, not the host's.
    }
  }
  mounts.clear()
}

// ── Message handling ─────────────────────────────────────────────────

self.onmessage = (event: MessageEvent<HostToWorkerMessage>) => {
  const msg = event.data
  switch (msg.type) {
    case 'load': {
      loadModule(msg.moduleText, msg.expected, msg.policy).catch(
        (err: unknown) => {
          post({ type: 'load-error', error: errorText(err) })
        },
      )
      break
    }
    case 'initialize': {
      Promise.resolve(instance?.initialize?.(msg.config))
        .then(() => post({ type: 'result', id: msg.id, ok: true, value: null }))
        .catch((err: unknown) =>
          post({
            type: 'result',
            id: msg.id,
            ok: false,
            error: errorText(err),
          }),
        )
      break
    }
    case 'execute': {
      if (!instance) {
        post({
          type: 'result',
          id: msg.id,
          ok: false,
          error: 'Plugin not loaded',
        })
        break
      }
      instance
        .execute(msg.params)
        .then((value) => post({ type: 'result', id: msg.id, ok: true, value }))
        .catch((err: unknown) =>
          post({
            type: 'result',
            id: msg.id,
            ok: false,
            error: errorText(err),
          }),
        )
      break
    }
    case 'subscribe': {
      if (!instance?.subscribe) {
        post({
          type: 'subscribe-error',
          subId: msg.subId,
          error: 'Plugin does not support streaming subscriptions',
        })
        break
      }
      try {
        const unsubscribe = instance.subscribe(msg.params, (data) => {
          post({ type: 'stream', subId: msg.subId, data })
        })
        subscriptions.set(msg.subId, unsubscribe)
      } catch (err) {
        post({
          type: 'subscribe-error',
          subId: msg.subId,
          error: errorText(err),
        })
      }
      break
    }
    case 'unsubscribe': {
      const unsubscribe = subscriptions.get(msg.subId)
      subscriptions.delete(msg.subId)
      try {
        unsubscribe?.()
      } catch {
        // Plugin unsubscribe failure is non-fatal
      }
      break
    }
    case 'ui-mount': {
      const { mountId } = msg
      if (!uiRuntime) {
        post({
          type: 'ui-mount-error',
          mountId,
          error: 'This plugin has no panels',
        })
        break
      }
      try {
        mounts.get(mountId)?.unmount()
        const mounted = uiRuntime.mount(msg.panelId, {
          context: msg.context,
          send: (message) => {
            try {
              post({ type: 'ui-message', mountId, message })
            } catch (err) {
              // Not cloneable (a function slipped through): report, drop.
              post({ type: 'ui-mount-error', mountId, error: errorText(err) })
            }
          },
        })
        mounts.set(mountId, mounted)
      } catch (err) {
        post({ type: 'ui-mount-error', mountId, error: errorText(err) })
      }
      break
    }
    case 'ui-context': {
      try {
        mounts.get(msg.mountId)?.setContext(msg.context)
      } catch (err) {
        post({
          type: 'ui-mount-error',
          mountId: msg.mountId,
          error: errorText(err),
        })
      }
      break
    }
    case 'ui-invoke': {
      try {
        mounts.get(msg.mountId)?.invoke(msg.callbackId, msg.args)
      } catch (err) {
        post({
          type: 'ui-mount-error',
          mountId: msg.mountId,
          error: errorText(err),
        })
      }
      break
    }
    case 'ui-unmount': {
      const mounted = mounts.get(msg.mountId)
      mounts.delete(msg.mountId)
      try {
        mounted?.unmount()
      } catch {
        // ignore
      }
      break
    }
    case 'ping': {
      post({ type: 'pong', nonce: msg.nonce })
      break
    }
    case 'destroy': {
      unmountAll()
      for (const [, unsubscribe] of subscriptions) {
        try {
          unsubscribe()
        } catch {
          // ignore
        }
      }
      subscriptions.clear()
      Promise.resolve(instance?.destroy?.())
        .catch(() => {})
        .finally(() =>
          post({ type: 'result', id: msg.id, ok: true, value: null }),
        )
      instance = null
      break
    }
  }
}
