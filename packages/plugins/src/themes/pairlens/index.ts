// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { ThemeDefinition } from '../types.ts'

// Pairlens, the look the terminal has with no theme on: Graphite in dark and
// Paper in light. The values are the ones in the design system's `tokens.css`,
// spelled out here so that the look can be named, previewed next to the others
// and put on a single element. `packages/design-system/src/__tests__/house-theme.test.ts` holds the two
// together.
const theme: ThemeDefinition = {
  id: 'pairlens',
  name: 'Pairlens',
  light: {
    '--background': '#f6f3ee',
    '--foreground': '#231e19',
    '--card': '#fefdfa',
    '--card-foreground': '#231e19',
    '--popover': '#fefdfa',
    '--popover-foreground': '#231e19',
    '--primary': '#575ac2',
    '--primary-foreground': '#ffffff',
    '--secondary': '#efece8',
    '--secondary-foreground': '#231e19',
    '--muted': '#efece8',
    '--muted-foreground': '#69625b',
    '--accent': '#efece8',
    '--accent-foreground': '#231e19',
    '--destructive': 'oklch(0.55 0.2 24)',
    '--destructive-foreground': '#ffffff',
    '--border': '#e0dcd5',
    '--input': '#e0dcd5',
    '--ring': '#575ac2',
    '--chart-1': 'oklch(0.55 0.2 25)',
    '--chart-2': 'oklch(0.56 0.14 158)',
    '--chart-3': 'oklch(0.52 0.16 278)',
    '--chart-4': 'oklch(0.62 0.14 70)',
    '--chart-5': 'oklch(0.56 0.18 320)',
    '--radius': '0.75rem',
  },
  dark: {
    '--background': '#0a0806',
    '--foreground': '#edebe7',
    '--card': '#110e0b',
    '--card-foreground': '#edebe7',
    '--popover': '#1a1713',
    '--popover-foreground': '#edebe7',
    '--primary': '#929bf5',
    '--primary-foreground': '#14110d',
    '--secondary': '#1a1713',
    '--secondary-foreground': '#edebe7',
    '--muted': '#1a1713',
    '--muted-foreground': '#a09b95',
    '--accent': '#282521',
    '--accent-foreground': '#edebe7',
    '--destructive': 'oklch(0.64 0.19 22)',
    '--destructive-foreground': '#edebe7',
    '--border': '#282521',
    '--input': '#282521',
    '--ring': '#929bf5',
    '--chart-1': 'oklch(0.64 0.2 25)',
    '--chart-2': 'oklch(0.74 0.15 158)',
    '--chart-3': 'oklch(0.7 0.14 278)',
    '--chart-4': 'oklch(0.78 0.13 85)',
    '--chart-5': 'oklch(0.7 0.16 320)',
    '--radius': '0.75rem',
  },
  // No chart palette: the engine's own colours are this look's.
}

export const pairlensThemeManifest: PluginManifest = {
  id: 'pairlens',
  name: 'Pairlens',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'The look of Pairlens itself: graphite in dark, paper in light, iris for what you press',
  capabilities: [
    {
      id: 'theme:override',
      singleton: true,
      markets: ['*'],
      priority: 1,
      streaming: false,
    },
  ],
  metadata: { family: 'themes' },
  config: {},
  theme: {
    entry: 'pairlens',
    previewColors: {
      light: ['#fefdfa', '#231e19', '#575ac2', '#cc2631', '#008c53'],
      dark: ['#1a1713', '#edebe7', '#929bf5', '#e94f55', '#40c786'],
    },
  },
}

export function createPairlensThemePlugin(
  manifest: PluginManifest,
): PluginInstance {
  async function execute(_params: PluginExecuteParams): Promise<unknown> {
    return theme
  }

  return {
    manifest,
    status: 'installed',
    config: {},
    execute,
  }
}
