// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Message protocol between the plugin sandbox host (main thread) and the
 * sandbox worker. All payloads must be structured-cloneable.
 */
import type { PluginExecuteParams } from '@pairlens/plugin-system'
import type { RemotePanelContext } from '@pairlens/plugin-ui/schema'

/** Options that tighten the sandbox for one load. */
export type SandboxLoadPolicy = {
  /**
   * Lock the code-loading primitives (eval, the Function constructors,
   * string timers, `URL.createObjectURL`) before the plugin module is
   * imported. Community-signed code always loads this way: its bytes were
   * built from reviewed source, and nothing else may run.
   */
  hardened?: boolean
  /**
   * The hosts the user agreed to. When set, the worker allows only the
   * manifest hosts that are also on this list, so an update that adds a
   * host gets no traffic to it until the user approves.
   */
  consentedHosts?: ReadonlyArray<string>
}

export type HostToWorkerMessage =
  | {
      type: 'load'
      moduleText: string
      /**
       * Identity the host expects the module to declare (from the registry
       * entry / package manifest / cache meta). The worker rejects modules
       * whose exported manifest does not match, so a module cannot
       * impersonate another plugin id.
       */
      expected?: { id: string; version: string }
      policy?: SandboxLoadPolicy
    }
  | { type: 'initialize'; id: number; config: Record<string, unknown> }
  | { type: 'execute'; id: number; params: PluginExecuteParams }
  | { type: 'subscribe'; subId: string; params: PluginExecuteParams }
  | { type: 'unsubscribe'; subId: string }
  | { type: 'destroy'; id: number }
  // ── Remote UI (see @pairlens/plugin-ui) ──
  | {
      type: 'ui-mount'
      mountId: string
      panelId: string
      context: RemotePanelContext
    }
  | { type: 'ui-context'; mountId: string; context: RemotePanelContext }
  | {
      type: 'ui-invoke'
      mountId: string
      callbackId: string
      args: Array<unknown>
    }
  | { type: 'ui-unmount'; mountId: string }
  | { type: 'ping'; nonce: number }

/**
 * Everything here comes from a worker that runs untrusted code, which can
 * also call `self.postMessage` directly. The host treats every field as
 * hostile: `ui-message` payloads go through the remote UI schema checks.
 */
export type WorkerToHostMessage =
  | {
      type: 'loaded'
      manifest: unknown
      /** Panel ids the module's `ui` runtime renders, when it has one. */
      uiPanels?: Array<string>
      /** True when the hardening locks were installed and verified. */
      hardened?: boolean
    }
  | { type: 'load-error'; error: string }
  | { type: 'result'; id: number; ok: true; value: unknown }
  | { type: 'result'; id: number; ok: false; error: string }
  | { type: 'stream'; subId: string; data: unknown }
  | { type: 'subscribe-error'; subId: string; error: string }
  | { type: 'ui-message'; mountId: string; message: unknown }
  | { type: 'ui-mount-error'; mountId: string; error: string }
  | { type: 'pong'; nonce: number }

/** Error message marker for modules that need main-realm APIs (bare imports). */
export const SANDBOX_IMPORT_ERROR_HINT =
  'This plugin imports host UI modules and cannot run sandboxed — it requires an explicit full-trust grant.'
