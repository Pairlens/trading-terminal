// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where you were on the web: the page each panel was on, the ones you saved,
 * the ones you were on before, and how big you like each site.
 *
 * On this device and nowhere else. A board that is synced or shared carries
 * the site or the address its owner chose for a panel, never where they went
 * from there.
 */
import { create } from 'zustand'

import { STORAGE_PREFIX } from '@/hooks/use-persisted-state'

const STORAGE_KEY = `${STORAGE_PREFIX}web-panel`

export type VisitedPage = {
  url: string
  title: string
  icon: string
}

/** The page a panel was on, and what it was following at the time. */
export type LastPage = VisitedPage & { follows: string | null }

type Saved = {
  /** By panel. */
  last: Record<string, LastPage>
  visited: Array<VisitedPage>
  kept: Array<VisitedPage>
  /** By host, only where it is not 1. */
  zooms: Record<string, number>
  /** The mark on the chart, for the post being read. */
  mark: boolean
  /** Pages are dark while the terminal is. */
  darkPages: boolean
  /** Where the video goes when it leaves its panel. */
  corner: Corner
}

export type Corner = { x: 'left' | 'right'; y: 'top' | 'bottom' }

const MAX_LAST = 40
const MAX_VISITED = 40
const MAX_KEPT = 60

const EMPTY: Saved = {
  last: {},
  visited: [],
  kept: [],
  zooms: {},
  mark: true,
  darkPages: true,
  // The side away from the buy button.
  corner: { x: 'left', y: 'bottom' },
}

function asPage(value: unknown): VisitedPage | null {
  const page = (value ?? {}) as Record<string, unknown>
  const { url, title, icon } = page
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return null
  return {
    url,
    title: typeof title === 'string' ? title : '',
    icon: typeof icon === 'string' && icon.startsWith('https://') ? icon : '',
  }
}

function pages(value: unknown): Array<VisitedPage> {
  return Array.isArray(value)
    ? value.flatMap((entry) => asPage(entry) ?? [])
    : []
}

function cornerOf(value: unknown): Corner {
  const { x, y } = (value ?? {}) as Partial<Corner>
  return {
    x: x === 'right' ? x : EMPTY.corner.x,
    y: y === 'top' ? y : EMPTY.corner.y,
  }
}

export function readWebMemory(): Saved {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (!raw) return EMPTY
    const saved = JSON.parse(raw) as Record<string, unknown>
    const last: Record<string, LastPage> = {}
    for (const [id, entry] of Object.entries(saved['last'] ?? {})) {
      const page = asPage(entry)
      const follows = (entry as Record<string, unknown>)['follows']
      if (page)
        last[id] = {
          ...page,
          follows: typeof follows === 'string' ? follows : null,
        }
    }
    const zooms: Record<string, number> = {}
    for (const [host, zoom] of Object.entries(saved['zooms'] ?? {})) {
      if (typeof zoom === 'number' && zoom >= 0.25 && zoom <= 4)
        zooms[host] = zoom
    }
    return {
      last,
      visited: pages(saved['visited']),
      kept: pages(saved['kept']),
      zooms,
      mark: saved['mark'] !== false,
      darkPages: saved['darkPages'] !== false,
      corner: cornerOf(saved['corner']),
    }
  } catch {
    return EMPTY
  }
}

type WebMemory = Saved & {
  /** A panel is on a page now. */
  isOn: (paneId: string, page: LastPage) => void
  /** Somebody stayed on it long enough to call it a visit. */
  visit: (page: VisitedPage) => void
  toggleKept: (page: VisitedPage) => void
  setZoom: (host: string, zoom: number) => void
  setMark: (mark: boolean) => void
  setDarkPages: (darkPages: boolean) => void
  setCorner: (corner: Corner) => void
  /** Everything about where you were. What you saved stays. */
  forgetVisits: () => void
}

export const useWebMemory = create<WebMemory>((set, get) => {
  const keep = (next: Partial<Saved>) => {
    set(next)
    const { last, visited, kept, zooms, mark, darkPages, corner } = get()
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          last,
          visited,
          kept,
          zooms,
          mark,
          darkPages,
          corner,
        }),
      )
    } catch {
      // Full or forbidden: it is remembered until the window closes.
    }
  }
  return {
    ...readWebMemory(),
    isOn: (paneId, page) => {
      const { [paneId]: before, ...others } = get().last
      if (
        before?.url === page.url &&
        before.title === page.title &&
        before.icon === page.icon &&
        before.follows === page.follows
      )
        return
      // Newest last, so the ones to drop are at the front.
      const entries = [...Object.entries(others), [paneId, page] as const]
      keep({ last: Object.fromEntries(entries.slice(-MAX_LAST)) })
    },
    visit: (page) =>
      keep({
        visited: [
          page,
          ...get().visited.filter((entry) => entry.url !== page.url),
        ].slice(0, MAX_VISITED),
      }),
    toggleKept: (page) => {
      const { kept } = get()
      const others = kept.filter((entry) => entry.url !== page.url)
      keep({
        kept:
          others.length < kept.length
            ? others
            : [page, ...kept].slice(0, MAX_KEPT),
      })
    },
    setZoom: (host, zoom) => {
      const { [host]: _, ...others } = get().zooms
      keep({ zooms: zoom === 1 ? others : { ...others, [host]: zoom } })
    },
    setMark: (mark) => keep({ mark }),
    setDarkPages: (darkPages) => keep({ darkPages }),
    setCorner: (corner) => keep({ corner }),
    forgetVisits: () => keep({ last: {}, visited: [] }),
  }
})
