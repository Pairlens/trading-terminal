// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A treemap of tiles: area for size, colour for direction and force.
 *
 * Real buttons laid over a measured box, rather than an SVG drawing. A tile
 * holds a name, a venue and a figure, and text that has to wrap, truncate and
 * take focus is what HTML is for. The layout itself is `lib/treemap`.
 *
 * What a tile says is the caller's: it gets the box in pixels and answers with
 * whatever fits, because "what matters first" is different for a pool than for
 * a coin. Its identity is the caller's too, and `keyOf` must be a real id: two
 * pools of the same pair are two tiles.
 */
import { useCallback, useMemo, useRef, useState } from 'react'

import { cn } from '@pairlens/ui/lib/utils'

import { treemap } from '@/lib/treemap'

/** Air between two tiles, in px. */
const GAP = 4
/** Under this in either direction a tile is a speck nobody can click. */
const MIN_SIDE = 6

export type TreemapGridProps<T> = {
  data: ReadonlyArray<T>
  /** Tile area. Callers drop zero-size items before passing them in. */
  sizeOf: (item: T) => number
  /** The tile's fill, and the ink that reads on it. */
  paint: (item: T) => { background: string; color?: string }
  /** Stable identity. Never a display label. */
  keyOf: (item: T) => string
  /** The whole tile in words: its accessible name and its tooltip. */
  describe: (item: T) => string
  /** What the tile shows at this size, in px. */
  children: (
    item: T,
    box: { width: number; height: number },
    selected: boolean,
  ) => React.ReactNode
  /** `keyOf` of the selected item, if any. */
  selected?: string | null
  onSelect: (item: T) => void
  /** Double click. The commitment, where select is the cheap look. */
  onActivate?: (item: T) => void
  className?: string
}

export function TreemapGrid<T>({
  data,
  sizeOf,
  paint,
  keyOf,
  describe,
  children,
  selected = null,
  onSelect,
  onActivate,
  className,
}: TreemapGridProps<T>) {
  const [box, setBox] = useState({ width: 0, height: 0 })
  const observer = useRef<ResizeObserver | null>(null)
  const measure = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    const read = () =>
      setBox((was) =>
        was.width === el.clientWidth && was.height === el.clientHeight
          ? was
          : { width: el.clientWidth, height: el.clientHeight },
      )
    read()
    observer.current = new ResizeObserver(read)
    observer.current.observe(el)
  }, [])

  const rects = useMemo(
    // The gap is taken off every tile's right and bottom edge, so the box is
    // laid out that much wider and the outer edges still meet the pane.
    () => treemap(data.map(sizeOf), box.width + GAP, box.height + GAP),
    [data, sizeOf, box],
  )

  return (
    <div
      className={cn('relative min-h-0 flex-1 overflow-hidden', className)}
      ref={measure}
    >
      {box.width > 0 &&
        data.map((item, index) => {
          const width = rects[index].width - GAP
          const height = rects[index].height - GAP
          if (width < MIN_SIDE || height < MIN_SIDE) return null
          const key = keyOf(item)
          const on = key === selected
          const label = describe(item)
          return (
            <button
              aria-label={label}
              aria-pressed={on}
              className="absolute top-0 left-0 cursor-pointer overflow-hidden text-left outline-hidden transition-[translate,width,height,background-color,scale] duration-300 ease-out hover:scale-[0.985] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:scale-[0.97] motion-reduce:transition-none"
              key={key}
              onClick={() => onSelect(item)}
              onDoubleClick={() => onActivate?.(item)}
              style={{
                ...paint(item),
                width,
                height,
                borderRadius: Math.min(12, Math.min(width, height) / 4),
                translate: `${rects[index].x}px ${rects[index].y}px`,
              }}
              title={label}
              type="button"
            >
              {children(item, { width, height }, on)}
            </button>
          )
        })}
    </div>
  )
}
