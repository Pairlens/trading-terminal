// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { storyPictures } from '../story-image'
import { appServerUrl } from '@/lib/api'

const ORIGINAL = 'https://publisher.example/huge.png'
const HASH = 'a'.repeat(32)

describe('storyPictures', () => {
  test('the small copy first, then the publisher’s own', () => {
    const article = {
      bannerImage: ORIGINAL,
      bannerSmall: `/api/news-picture/${HASH}-320.webp`,
      bannerLarge: `/api/news-picture/${HASH}-960.webp`,
    }
    expect(storyPictures(article, 'small')).toEqual([
      `${appServerUrl}/api/news-picture/${HASH}-320.webp`,
      ORIGINAL,
    ])
    expect(storyPictures(article, 'large')[0]).toEndWith('-960.webp')
  })

  test('a server without copies leaves the publisher’s', () => {
    expect(storyPictures({ bannerImage: ORIGINAL }, 'small')).toEqual([
      ORIGINAL,
    ])
  })

  test('a story without a picture has none', () => {
    expect(storyPictures({ bannerImage: null }, 'large')).toEqual([])
  })

  test.each(['https://elsewhere.example/a.webp', '//elsewhere.example/a', ''])(
    'a copy at %p is not on our server and is left out',
    (bannerSmall) => {
      expect(
        storyPictures({ bannerImage: ORIGINAL, bannerSmall }, 'small'),
      ).toEqual([ORIGINAL])
    },
  )
})

// The originals weigh up to three megabytes. A place that draws one directly
// looks the same on a fast connection, so nobody would notice.
test('every place that shows a story draws it through StoryImage', () => {
  const src = join(import.meta.dir, '../../..')
  for (const file of [
    'components/news/news-shared.tsx',
    'components/news/news-reader.tsx',
    'mobile/screens/news-reader-sheet.tsx',
  ]) {
    const text = readFileSync(join(src, file), 'utf8')
    expect(text).toContain('<StoryImage')
    expect(text).not.toMatch(/src=\{[^}]*bannerImage/)
  }
})
