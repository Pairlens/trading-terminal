// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The bundled themes with their colours, without a plugin manager.
 *
 * Two places need them where the plugins cannot answer: the welcome tour runs
 * outside the terminal, and the Plugin Store shows what a theme looks like
 * before it is installed or switched on. The import is a chunk of its own, so
 * nothing pays for eighteen palettes until it is about to draw them.
 */
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type * as themeExports from '@pairlens/plugins/themes'
import type { ThemeDefinition } from '@pairlens/plugins/themes'

export type BundledTheme = {
  id: string
  name: string
  swatches: { light: Array<string>; dark: Array<string> }
  definition: ThemeDefinition
}

type ThemesModule = typeof themeExports
type ThemeFactory = (manifest: PluginManifest) => PluginInstance

/**
 * Mirrors BOOTSTRAP_THEME_PLUGINS. Listed here rather than imported from the
 * bootstrap bundle because that module pulls in every market connector.
 */
function bundledEntries(
  m: ThemesModule,
): Array<[PluginManifest, ThemeFactory]> {
  return [
    [m.pairlensThemeManifest, m.createPairlensThemePlugin],
    [m.zenTradingManifest, m.createZenTradingPlugin],
    [m.cyberpunkNeonManifest, m.createCyberpunkNeonPlugin],
    [m.earthTonesManifest, m.createEarthTonesPlugin],
    [m.terminalClassicManifest, m.createTerminalClassicPlugin],
    [m.cryptoGoldManifest, m.createCryptoGoldPlugin],
    [m.arcticBlueManifest, m.createArcticBluePlugin],
    [m.infraredManifest, m.createInfraredPlugin],
    [m.emeraldMatrixManifest, m.createEmeraldMatrixPlugin],
    [m.royalVioletManifest, m.createRoyalVioletPlugin],
    [m.midnightEmberManifest, m.createMidnightEmberPlugin],
    [m.sakuraBloomManifest, m.createSakuraBloomPlugin],
    [m.electricLimeManifest, m.createElectricLimePlugin],
    [m.burntOrangeManifest, m.createBurntOrangePlugin],
    [m.nightCityManifest, m.createNightCityPlugin],
    [m.eyeComfortManifest, m.createEyeComfortPlugin],
    [m.highContrastManifest, m.createHighContrastPlugin],
    [m.boomergManifest, m.createBoomergPlugin],
  ]
}

/** Theme plugins ignore the context: they resolve to a static definition. */
const NO_CONTEXT = {
  pair: '',
  market: '',
  timeframe: '',
  mode: 'paper',
  country: '',
} as const

/** What a theme plugin paints. */
export async function themeDefinitionOf(
  plugin: Pick<PluginInstance, 'execute'>,
): Promise<ThemeDefinition> {
  return (await plugin.execute({
    capability: 'theme:override',
    params: {},
    context: NO_CONTEXT,
  })) as ThemeDefinition
}

async function load(): Promise<Array<BundledTheme>> {
  const themes = await import('@pairlens/plugins/themes')
  const out: Array<BundledTheme> = []
  for (const [manifest, factory] of bundledEntries(themes)) {
    try {
      out.push({
        id: manifest.id,
        name: manifest.name,
        swatches: manifest.theme?.previewColors ?? { light: [], dark: [] },
        definition: await themeDefinitionOf(factory(manifest)),
      })
    } catch {
      // A theme that fails to resolve simply isn't offered.
    }
  }
  return out
}

let loading: Promise<Array<BundledTheme>> | null = null

/** Loaded once. A chunk that did not arrive is asked for again next time. */
export function loadBundledThemes(): Promise<Array<BundledTheme>> {
  loading ??= load().catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}
