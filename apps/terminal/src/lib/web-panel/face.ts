// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the tab of a web panel is called. "Web" four times over is no use, so
 * it is the site, or the title of the page when there can be several of the
 * same site next to each other.
 */
import { hostOf, pageName, siteAt } from './address'
import { SITES, isSiteId } from './sites'
import type { PaneInstance } from '@/lib/layout/types'

export type TabFace = {
  name: string
  /** Where its icon comes from. Empty on a page that is still empty. */
  url: string
  icon: string
}

type On = { url: string; title: string; icon: string }

export function faceOf(
  overrides: PaneInstance['overrides'],
  on: On | undefined,
): TabFace | null {
  const { site, url } = overrides ?? {}
  if (isSiteId(site)) {
    // Its search, or anywhere else on the same site.
    if (!on || siteAt(on.url)?.id === site) {
      const title = on && isOnePage(on.url) ? pageName(on.title, on.url) : ''
      return {
        name: oneLine(title) || SITES[site].name,
        url: on?.url ?? SITES[site].home,
        icon: on?.icon ?? '',
      }
    }
  } else if (typeof url !== 'string' || !url) return null
  const at = on ?? { url: String(url ?? ''), title: '', icon: '' }
  const known = siteAt(at.url)
  return {
    name:
      (known && !isOnePage(at.url) ? known.name : '') ||
      oneLine(pageName(at.title, at.url)) ||
      hostOf(at.url),
    url: at.url,
    icon: at.icon,
  }
}

/** A video is one of many, and its title is what tells it from the next. */
const isOnePage = (url: string) =>
  siteAt(url)?.id === 'youtube' && /\/(watch|live|shorts)\b/.test(url)

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()
