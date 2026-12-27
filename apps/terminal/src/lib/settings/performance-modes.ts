// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
export type PerformanceMode = 'performance' | 'balanced' | 'energy-saver'

// Persistence contract shared with the desktop menu's synced accessor.
export const PERFORMANCE_MODE_KEY = 'performance-mode'
export const PERFORMANCE_MODE_DEFAULT: PerformanceMode = 'balanced'

/**
 * Canonical mode list (value + i18n label/description keys). Shared by the
 * settings dialog's performance section and the desktop View menu so both
 * render the same options and wording. The dialog attaches its own icons.
 */
export const PERFORMANCE_MODES: ReadonlyArray<{
  value: PerformanceMode
  labelKey: string
  descKey: string
}> = [
  {
    value: 'performance',
    labelKey: 'settings.performance.performance',
    descKey: 'settings.performance.performanceDescription',
  },
  {
    value: 'balanced',
    labelKey: 'settings.performance.balanced',
    descKey: 'settings.performance.balancedDescription',
  },
  {
    value: 'energy-saver',
    labelKey: 'settings.performance.energySaver',
    descKey: 'settings.performance.energySaverDescription',
  },
]
