// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The official plugins this registry serves from its own disk
 * (`static/modules/`), as opposed to the bundled ones it only lists.
 *
 * Kept apart from catalog.ts, which imports every bundled plugin's manifest
 * and with it most of the monorepo, so the "Sign official plugins" workflow
 * (scripts/sign-official.ts) can read this list without `bun install`: only
 * a type is imported, and types are erased before anything runs.
 *
 * Changing a module here or its bytes on disk is all a release takes: the
 * workflow signs it when the change lands on main and commits the signature
 * to `signatures/official.json`, which is what the registry serves.
 */
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'

export const OFFICIAL_LOCAL_ENTRIES: Array<RegistryPluginEntry> = [
  {
    manifest: {
      id: 'dev-starter',
      name: 'Dev Starter',
      version: '0.1.0',
      author: 'Pairlens',
      description:
        'A starter plugin demonstrating the Plugin SDK — use as a template for building your own plugins',
      homepage: 'https://pairlens.finance',
      capabilities: [],
      config: {},
      contributes: {
        panels: [
          {
            id: 'hello',
            label: 'Hello World',
            icon: 'Sparkles',
            category: 'discovery',
            description: 'A demo panel showing SDK hooks in action',
          },
        ],
        commands: [
          {
            id: 'greet',
            label: 'Dev Starter: Say Hello',
            icon: 'Sparkles',
          },
        ],
      },
    },
    category: 'discovery',
    tagline:
      'A starter plugin demonstrating the Plugin SDK — build your own plugins with this template',
    longDescription:
      'The Dev Starter plugin is a minimal working example of a Pairlens plugin that uses the Plugin SDK. It contributes a single "Hello World" panel that demonstrates usePanePair(), useAuth(), useNotify(), and other SDK hooks. Use it as a starting point for building your own plugins.',
    moduleUrl: '/static/modules/dev-starter.js',
    latestVersion: '0.1.0',
    bundled: false,
  },
  {
    manifest: {
      id: 'dev-sync',
      name: 'Dev Sync',
      version: '0.1.0',
      author: 'Pairlens',
      description:
        'Demonstrates cross-panel communication via the Service Registry — one panel controls another',
      homepage: 'https://pairlens.finance',
      capabilities: [],
      config: {},
      contributes: {
        panels: [
          {
            id: 'controller',
            label: 'Sync Controller',
            icon: 'Radio',
            category: 'discovery',
            description:
              'Sends commands to the Sync Display panel via the Service Registry',
          },
          {
            id: 'display',
            label: 'Sync Display',
            icon: 'Monitor',
            category: 'discovery',
            description:
              'Receives and renders commands from the Sync Controller panel',
          },
        ],
      },
    },
    category: 'discovery',
    tagline:
      'Cross-panel communication demo — one panel controls another via the Service Registry',
    longDescription:
      'The Dev Sync plugin demonstrates cross-panel communication using the Service Registry. It contributes two panels: a Controller that discovers and calls a service, and a Display that registers the service. Open both panels to see real-time cross-panel sync with color changes, messages, and ping counts. Use this as a template for building plugins that need inter-panel communication.',
    moduleUrl: '/static/modules/dev-sync.js',
    latestVersion: '0.1.0',
    bundled: false,
  },
]
