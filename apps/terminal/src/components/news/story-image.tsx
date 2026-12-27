// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'

import type { ComponentProps } from 'react'
import type { NewsArticle } from '@pairlens/shared/instrument-types'

import { NearImage } from '@/components/panes/near-image'
import { appServerUrl } from '@/lib/api'

/** 320 pixels wide for a row of a list, 960 for the top of a story. */
export type StoryImageSize = 'small' | 'large'

/**
 * Where a story's picture can be had, best first: the copy the App Server made
 * small, then the publisher's own, which can weigh two megabytes.
 */
export function storyPictures(
  article: Pick<NewsArticle, 'bannerImage' | 'bannerSmall' | 'bannerLarge'>,
  size: StoryImageSize,
): Array<string> {
  return [
    onServer(size === 'small' ? article.bannerSmall : article.bannerLarge),
    article.bannerImage,
  ].filter((src) => src !== null)
}

/** Only a path on the server we asked, whatever the feed says. */
function onServer(copy: string | undefined): string | null {
  return copy && /^\/(?!\/)/.test(copy) ? `${appServerUrl}${copy}` : null
}

/**
 * The picture of a story. When the small copy does not come it tries the
 * publisher's, and says `onGone` when there is nothing left to try.
 */
export function StoryImage({
  article,
  size,
  near = false,
  onGone,
  ...props
}: Omit<ComponentProps<'img'>, 'src' | 'alt' | 'onError' | 'ref'> & {
  article: NewsArticle
  size: StoryImageSize
  /** In a list: wait until it is about to be seen. */
  near?: boolean
  onGone: () => void
}) {
  // By address and not by step, so another story starts with its own copy.
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const left = storyPictures(article, size).filter((src) => !failed.has(src))
  const src = left[0]
  if (!src) return null

  const onError = () => {
    setFailed((before) => new Set(before).add(src))
    if (left.length === 1) onGone()
  }
  if (near) {
    const { loading: _lazyAlready, ...rest } = props
    return <NearImage {...rest} src={src} alt="" onError={onError} />
  }

  // The reader opens out of a row that already shows the small copy: that one
  // stands in until the large one is there. Not under a picture that waits its
  // turn, because a background does not wait.
  const small =
    size === 'large' && src !== article.bannerImage && props.loading !== 'lazy'
      ? onServer(article.bannerSmall)
      : null
  const style = small
    ? {
        ...props.style,
        backgroundImage: `url(${JSON.stringify(small)})`,
        backgroundPosition: 'center',
        backgroundSize: 'cover',
      }
    : props.style
  return <img {...props} style={style} src={src} alt="" onError={onError} />
}
