// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import * as factories from '@pairlens/plugins/themes'
import type { ThemeDefinition } from '@pairlens/plugins/themes'
import type { PluginInstance, PluginManifest } from '@pairlens/plugin-system'

/** Every bundled theme, as the definition the terminal applies. The gallery
 * shows the components in each, and the contrast tests measure each. */
export async function loadThemes(): Promise<Array<ThemeDefinition>> {
  const create = Object.entries(factories).filter(([name]) =>
    name.startsWith('create'),
  ) as Array<[string, (manifest: PluginManifest) => PluginInstance]>
  return Promise.all(
    create.map(async ([, factory]) => {
      const plugin = factory({} as PluginManifest)
      return (await plugin.execute({
        capability: 'theme:override',
        params: {},
        context: {
          pair: '',
          market: '',
          timeframe: '',
          mode: 'paper',
          country: '',
        },
      })) as ThemeDefinition
    }),
  )
}
