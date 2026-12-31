/**
 * BTB Funding History: a read-only pane that shows what funding spreads
 * between perp venues earned after fees. See README.md for the data source
 * and how the numbers are worked out.
 */
import { definePanels } from '@pairlens/plugin-ui'

import manifestJson from '../manifest.json'
import { FundingPanel } from './funding-panel'

export const manifest = manifestJson

export function createPlugin() {
  return {
    manifest: manifestJson,
    status: 'installed' as const,
    config: {},
    // This plugin serves no capability; it only brings a pane.
    execute: async () => null,
    ui: definePanels({ 'funding-history': FundingPanel }),
  }
}
