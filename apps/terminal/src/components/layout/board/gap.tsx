// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The place a panel is about to take, open at its real size.
 *
 * The board makes room for it while the panel is still in your hand, so what
 * you see before letting go is what you get after. Its colour, its words and
 * its picture say which move it is.
 */
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui/lib/utils'
import { HEAD_HEIGHT } from './geometry'
import { MOVE_COLOR, MovePicture } from './move-picture'
import type { Held, Landing } from './hand'
import type { PlaceKind } from './move-picture'
import type { PlacedBoard, Rect } from './geometry'
import { MOVE_KIND } from '@/lib/layout/moves'

/** A gap reaches a little past the panel it is for. */
const OUT = 4

const WORDS = {
  tab: 'layout.dropZone.addAsTab',
  tabs: 'layout.dropZone.addAsTabs',
  top: 'layout.dropZone.splitTop',
  bottom: 'layout.dropZone.splitBottom',
  column: 'layout.dropZone.newColumn',
}

const grown = (rect: Rect): Rect => ({
  x: rect.x - OUT,
  y: rect.y - OUT,
  w: rect.w + OUT * 2,
  h: rect.h + OUT * 2,
})

/** The same, under a row of names. */
const under = (rect: Rect): Rect => ({
  x: rect.x - OUT,
  y: rect.y + HEAD_HEIGHT.tabs + 2,
  w: rect.w + OUT * 2,
  h: rect.h - HEAD_HEIGHT.tabs - 2 + OUT,
})

type GapLook = {
  rect: Rect
  kind: PlaceKind
  words?: string
  shape: 'panel' | 'column' | 'folder'
  /** Its old place, before it has been anywhere else. */
  quiet?: boolean
  /** The new column comes in on the left, so the picture turns around. */
  mirrored?: boolean
  /** Its own old place says so at the bottom, clear of the hand. */
  low?: boolean
}

function gapFor(
  held: Held | null,
  landing: Landing | null,
  board: PlacedBoard,
  size: { h: number },
): GapLook | null {
  if (!held) {
    // Still under the panel while it flies the last bit.
    const cell = landing && board.cellOf(landing.paneId)
    if (!cell || landing.target?.zone === 'tab') return null
    if (!landing.target) {
      return landing.thud
        ? { rect: grown(cell), kind: 'home', shape: 'panel' }
        : null
    }
    const { zone } = landing.target
    return {
      rect: zone === 'center' ? under(cell) : grown(cell),
      kind: MOVE_KIND[zone],
      shape: 'panel',
    }
  }
  const { target, home } = held
  if (!target) {
    if (!home) return null
    const rect = held.tab ? under(home) : grown(home)
    return {
      rect,
      kind: 'home',
      words: held.left
        ? 'layout.dropZone.putItBack'
        : 'layout.dropZone.itsPlace',
      shape: 'panel',
      quiet: !held.left,
      low: home.x > 200 || home.y + home.h < size.h - 90,
    }
  }
  const { zone } = target
  const cell = board.cellOf(held.hold.lead)
  if (!cell || zone === 'tab') return null
  const kind = MOVE_KIND[zone]
  if (zone === 'left' || zone === 'right') {
    const column = board.columns.find((c) => c.column.id === cell.column.id)
    return column
      ? {
          rect: column,
          kind,
          words: WORDS[kind],
          shape: 'column',
          mirrored: zone === 'left',
        }
      : null
  }
  if (zone === 'center') {
    const several = held.panes.length > 1
    return {
      rect: under(cell),
      kind,
      words: several ? WORDS.tabs : WORDS.tab,
      shape: cell.cell.panes[0]?.id === held.panes[0]?.id ? 'folder' : 'panel',
    }
  }
  return { rect: grown(cell), kind, words: WORDS[kind], shape: 'panel' }
}

export function Gap({
  held,
  landing,
  board,
  size,
}: {
  held: Held | null
  landing: Landing | null
  board: PlacedBoard
  size: { w: number; h: number }
}) {
  const { t } = useTranslation()
  const look = gapFor(held, landing, board, size)
  if (!look) return null
  const { rect, kind, words, shape, quiet, mirrored, low } = look
  const small = rect.h < 200
  return (
    <div
      aria-hidden
      data-kind={kind}
      data-quiet={quiet ? '' : undefined}
      className={cn(
        'board-gap',
        shape === 'column' && 'board-gap-column',
        shape === 'folder' && 'board-gap-folder',
        small ? 'board-gap-small' : low && 'board-gap-low',
        mirrored && 'board-gap-mirrored',
      )}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: rect.h,
        ['--move' as string]: quiet ? 'var(--well)' : MOVE_COLOR[kind],
      }}
    >
      {words && (
        <div key={held?.turn} className="board-gap-say">
          <MovePicture kind={kind} />
          <p>{t(words)}</p>
        </div>
      )}
    </div>
  )
}
