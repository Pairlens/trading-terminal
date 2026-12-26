// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The results, and the block of colour that stands under the current one.
 *
 * The colour is one element that travels, not a background per row: it slides
 * to where you go, and it is joined to the preview on its right. Its corners
 * follow the scroll, so they are written to the DOM rather than rendered.
 */
import { useCallback, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { resultColor } from './result-look'
import { ResultRow } from './result-row'
import { HEADING_HEIGHT, ROW_HEIGHT, joinCorner } from './search-layout'
import { SourceLogo } from './search-sources'
import type { OmniSearchCategory } from './omni-search-types'
import type { PlacedRow, SearchLayout } from './search-layout'
import type { SearchPrices } from './use-search-prices'

/** What the line at the bottom of the list takes from it. */
const TAIL_ROOM = 54

type SearchListProps = {
  id: string
  layout: SearchLayout
  current: PlacedRow | undefined
  query: string
  prices: SearchPrices
  /** A different one is a different list, and that one starts at its top. */
  listKey: string
  /** How the current row was reached: it slides there, and maybe scrolls. */
  moved: 'key' | 'pointer' | null
  /** The line that stands over the bottom of the list, when there is one. */
  tail: React.ReactNode
  blockRef: React.RefObject<HTMLDivElement | null>
  listRef: React.RefObject<HTMLDivElement | null>
  onPoint: (row: PlacedRow) => void
  onOpen: (row: PlacedRow) => void
  onSeeAll: (category: OmniSearchCategory) => void
  onScroll: () => void
}

export function SearchList({
  id,
  layout,
  current,
  query,
  prices,
  listKey,
  moved,
  tail,
  blockRef,
  listRef,
  onPoint,
  onOpen,
  onSeeAll,
  onScroll,
}: SearchListProps) {
  const { t } = useTranslation()
  const markRef = useRef<HTMLDivElement>(null)
  const y = current?.y ?? null
  const hasTail = Boolean(tail)

  const join = useCallback(() => {
    const list = listRef.current
    const mark = markRef.current
    const block = blockRef.current
    if (!list || !block) return
    if (y === null || !mark) {
      block.style.borderRadius = ''
      return
    }
    const above = y - list.scrollTop
    const top = joinCorner(above)
    const bottom = joinCorner(list.clientHeight - above - ROW_HEIGHT)
    mark.style.setProperty('--notch-top', `${top.notch}px`)
    mark.style.setProperty('--notch-bottom', `${bottom.notch}px`)
    block.style.borderTopLeftRadius = `${top.block}px`
    block.style.borderBottomLeftRadius = `${bottom.block}px`
  }, [y, listRef, blockRef])

  const before = useRef({ listKey: '', key: '', y: 0 })
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const last = before.current
    if (current) before.current = { listKey, key: current.key, y: current.y }
    if (last.listKey !== listKey) {
      list.scrollTop = 0
    } else if (current && last.key === current.key) {
      // An answer came in above it: the page moves, the row does not.
      if (list.scrollTop > 0) list.scrollTop += current.y - last.y
    } else if (current && moved === 'key') {
      const top = current.y - (current.first ? HEADING_HEIGHT : 0)
      const bottom = current.y + ROW_HEIGHT + (hasTail ? TAIL_ROOM : 0)
      if (top < list.scrollTop) list.scrollTop = top
      else if (bottom > list.scrollTop + list.clientHeight) {
        list.scrollTop = bottom - list.clientHeight
      }
    }
    join()
  }, [current, listKey, moved, hasTail, join, listRef])

  // Rows slide under a still pointer when the list scrolls by key. Only a
  // pointer that really moved may take the current row.
  const pointer = useRef({ x: -1, y: -1 })

  const color = current ? resultColor(current.result) : undefined
  return (
    <div className="relative min-h-0 min-w-0">
      <div
        ref={listRef}
        id={id}
        role="listbox"
        aria-label={t('search.results')}
        onScroll={() => {
          join()
          onScroll()
        }}
        className="search-rows no-scrollbar absolute inset-0 -right-[3px] overflow-y-auto overscroll-contain"
      >
        <div
          className="relative"
          style={{ height: layout.height + (hasTail ? TAIL_ROOM : 0) }}
        >
          {current && (
            <div
              ref={markRef}
              aria-hidden
              data-moved={moved ?? undefined}
              className="search-mark"
              style={{
                height: ROW_HEIGHT,
                transform: `translateY(${current.y}px)`,
                background: color,
                color,
              }}
            />
          )}
          {layout.headings.map(({ key, group, y: top }) => (
            <div
              key={key}
              role="presentation"
              className="search-heading absolute right-[17px] left-3.5 flex items-center gap-2 text-[12.5px] font-medium text-muted-foreground"
              style={{ top, height: HEADING_HEIGHT }}
            >
              {group.source && (
                <span data-heading-logo={group.source} className="flex">
                  <SourceLogo id={group.source} className="size-4" />
                </span>
              )}
              {group.label}
              {group.total !== undefined &&
                group.category &&
                group.total > group.results.length && (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => onSeeAll(group.category!)}
                    className="ml-auto cursor-pointer hover:text-foreground"
                  >
                    {t('search.seeAll', { count: group.total })}
                  </button>
                )}
            </div>
          ))}
          {layout.rows.map((row, i) => {
            const on = row.key === current?.key
            return (
              <div
                key={row.key}
                id={`${id}-${i}`}
                role="option"
                aria-selected={on}
                data-on={on ? '' : undefined}
                onPointerMove={(event) => {
                  const { clientX, clientY } = event
                  const last = pointer.current
                  if (last.x === clientX && last.y === clientY) return
                  pointer.current = { x: clientX, y: clientY }
                  if (!on) onPoint(row)
                }}
                onClick={() => onOpen(row)}
                className={cn(
                  'search-row group/row absolute inset-x-0 flex cursor-pointer items-center gap-3 pr-[19px] pl-[13px] whitespace-nowrap data-on:text-ink',
                  row.late && 'search-arrives',
                )}
                style={{ top: row.y, height: ROW_HEIGHT }}
              >
                <ResultRow
                  result={row.result}
                  query={query}
                  on={on}
                  prices={prices}
                />
              </div>
            )
          })}
        </div>
      </div>
      {tail}
    </div>
  )
}
