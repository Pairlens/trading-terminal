// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The look of Pairlens itself.
 *
 * It is what the terminal wears with no theme on, and it is also one of the
 * eighteen bundled themes, because a wall of palettes without it would have no
 * way back. The two are the same values, so everything that stores or compares
 * a theme goes through here and treats them as one: `null` in storage, this id
 * on screen.
 */
export const HOUSE_THEME_ID = 'pairlens'

/** Its swatches, for the lists that cannot wait for a plugin to load. */
export const HOUSE_THEME_COLORS = {
  light: ['#fefdfa', '#231e19', '#575ac2', '#cc2631', '#008c53'],
  dark: ['#1a1713', '#edebe7', '#929bf5', '#e94f55', '#40c786'],
}

/** What to store for a theme somebody picked. */
export function themeToKeep(id: string | null): string | null {
  return id === HOUSE_THEME_ID ? null : id
}

/** Which tile has the check. */
export function shownThemeId(activeThemeId: string | null): string {
  return activeThemeId ?? HOUSE_THEME_ID
}

/** The order the palettes are shown in: ours, then the ones with most colour. */
const WALL: ReadonlyArray<string> = [
  HOUSE_THEME_ID,
  'crypto-gold',
  'night-city',
  'royal-violet',
  'boomerg',
  'emerald-matrix',
  'sakura-bloom',
  'cyberpunk-neon',
  'arctic-blue',
  'infrared',
  'electric-lime',
  'midnight-ember',
  'zen-trading',
  'earth-tones',
  'terminal-classic',
  'burnt-orange',
  'eye-comfort',
  'high-contrast',
]

export function byWallOrder(a: string, b: string): number {
  const place = (id: string) => {
    const at = WALL.indexOf(id)
    return at < 0 ? WALL.length : at
  }
  return place(a) - place(b)
}
