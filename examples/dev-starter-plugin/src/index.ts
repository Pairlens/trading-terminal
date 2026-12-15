// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Dev Starter: a FULL-TRUST plugin example. Its panel is a React component
 * that runs on the page, which only works for plugins from a publisher the
 * user trusts (a self-hosted registry, or a local install with the full
 * trust grant).
 *
 * Publishing to the community tier? Community plugins are always sandboxed,
 * so a React panel like this one cannot be installed from there. Start from
 * apps/registry/community/pairlens-example-panel instead: the same idea, a
 * pane of your own, built with @pairlens/plugin-ui and drawn by the terminal.
 */
import { lazy } from 'react'

import manifestJson from '../manifest.json'
import { HelloWorldPanel } from './panels/hello-world'
import type {
  PluginContext,
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-sdk'
// The manifest is the single source of truth — `manifest.json` is bundled into
// this module (so the module self-describes) and packaged alongside it in the
// plugin `.zip` (see the `package` script).

export const manifest = manifestJson as PluginManifest

export function createPlugin(m: PluginManifest): PluginInstance {
  return {
    manifest: m,
    status: 'installed',
    config: {},
    execute: async (_params: PluginExecuteParams) => null,
    executeCommand: (commandId: string, context: PluginContext) => {
      if (commandId === 'greet') {
        console.log('[dev-starter] Hello from the Dev Starter plugin!', context)
      }
    },
    getContributedComponents: () => ({
      hello: lazy(() => Promise.resolve({ default: HelloWorldPanel })),
    }),
  }
}
