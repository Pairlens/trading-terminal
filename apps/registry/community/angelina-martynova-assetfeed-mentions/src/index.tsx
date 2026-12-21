/**
 * AssetFeed Mentions: a community plugin with one pane. The module exports
 * `manifest` and `createPlugin`; the pane id below matches the one declared in
 * manifest.json under `contributes.panels`.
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
