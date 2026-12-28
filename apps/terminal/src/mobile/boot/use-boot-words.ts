// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Writes down what the outline of the next start says: the words of this
 * language, how big they fit this phone, and which kinds of market there are.
 * The other half is `lib/boot-screen.ts`.
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { useListedClasses } from '../lib/listed-classes'
import { TILE_ORDER } from '../lib/tile-order'
import { discoverTitleSize, tileNameSize } from '../lib/title-sizes'
import { BOOT_WORD_KEYS } from './boot-word-keys'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { rememberBootWords } from '@/lib/boot-screen'

export function useBootWords(banner: boolean): void {
  const { t, i18n } = useTranslation()
  const tiles = useListedClasses()

  useEffect(() => {
    const words: Record<string, string> = {}
    for (const [name, key] of Object.entries(BOOT_WORD_KEYS)) {
      words[name] = t(key)
    }
    for (const cls of TILE_ORDER) words[cls] = t(assetClassVisual(cls).nameKey)
    rememberBootWords({
      lang: i18n.language,
      words,
      sizes: {
        title: discoverTitleSize(words.title),
        tile: tileNameSize(tiles.map((cls) => words[cls])),
      },
      tiles,
      banner,
    })
  }, [t, i18n.language, tiles, banner])
}
