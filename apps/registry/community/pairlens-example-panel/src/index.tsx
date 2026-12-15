// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Mentions Example: the reference community plugin with a pane of its own.
 *
 * Copy this folder to start yours. The contract is small:
 *
 *   - the module exports `manifest` and `createPlugin`
 *   - every pane is declared in `manifest.json` under `contributes.panels`
 *     with `"render": "remote"`
 *   - `createPlugin()` returns `ui: definePanels({ <panel id>: Component })`,
 *     one component per declared pane
 *
 * The plugin runs in the sandbox worker. Its components render there, into
 * a tree of Pairlens elements that the terminal checks and draws. See
 * README.md in this folder for the rules and the full component list.
 */
import { definePanels } from '@pairlens/plugin-ui'

import manifestJson from '../manifest.json'
import { MentionsPanel } from './mentions-panel'

export const manifest = manifestJson

export function createPlugin() {
  return {
    manifest: manifestJson,
    status: 'installed' as const,
    config: {},
    // This plugin serves no capability; it only brings a pane.
    execute: async () => null,
    ui: definePanels({ mentions: MentionsPanel }),
  }
}
