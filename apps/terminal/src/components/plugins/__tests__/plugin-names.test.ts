// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { HOUSE_MARK_IDS } from '../plugin-mark'
import { pluginRowName } from '../plugin-names'
import { BUNDLED_POSTERS } from '../plugin-posters'
import { BOOTSTRAP_PLUGINS } from '@/lib/plugins/bootstrap-bundle'
import { loadBundledThemes } from '@/lib/theme/bundled-themes'
import { HOUSE_THEME_COLORS, HOUSE_THEME_ID } from '@/lib/theme/house-theme'

const manifests = BOOTSTRAP_PLUGINS.map(({ manifest }) => manifest)

describe('how a plugin looks in a row', () => {
  test('a plugin of ours has an icon of its own, not our logo again', () => {
    const plain = manifests
      .filter(
        ({ id, icon }) => (BUNDLED_POSTERS[id] ?? icon) === '/logo512.png',
      )
      .map(({ id }) => id)
      .filter((id) => !HOUSE_MARK_IDS.includes(id))
    expect(plain).toEqual([])
  })

  test('the names under the logos are short, and none is empty', () => {
    const long = manifests
      .filter((manifest) => !manifest.theme)
      .map(pluginRowName)
      .filter((name) => name.length === 0 || name.length > 15)
    expect(long).toEqual([])
  })
})

describe('the wall of themes', () => {
  test('every bundled theme is on it once', async () => {
    const themes = await loadBundledThemes()
    const ids = themes.map((theme) => theme.id)
    const bundled = manifests.filter((m) => m.theme).map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(bundled.filter((id) => !ids.includes(id))).toEqual([])
    expect(ids).toContain(HOUSE_THEME_ID)
  })

  test('the swatches of the default look are the theme’s own', () => {
    const house = manifests.find((m) => m.id === HOUSE_THEME_ID)
    expect(house?.theme?.previewColors).toEqual(HOUSE_THEME_COLORS)
  })
})
