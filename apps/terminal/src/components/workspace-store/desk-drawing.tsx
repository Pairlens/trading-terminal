// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A desk, painted. The geometry is `lib/workspace-store/desk-drawing.ts`.
 *
 * Two ways to use it. A card draws at one fixed ratio and lets the browser
 * scale it, so a wall of them costs nothing to resize. With `fit`, it fills the
 * box it is given and draws again at that size, so a mark is as thick in a
 * large drawing as in a small one and the names have room.
 */
import { memo, useCallback, useMemo, useRef, useState } from 'react'

import { cn } from '@pairlens/ui'

import type { DrawnPane } from '@/lib/workspace-store/desk-drawing'
import type { AssetClass } from '@/lib/workspace-store/types'
import type { TerminalLayout } from '@/lib/layout/types'
import { deskHue } from '@/lib/workspace-store/desk-hue'
import { drawDesk } from '@/lib/workspace-store/desk-drawing'
import { usePaneNames } from '@/hooks/use-pane-names'

/** The ratio of a card's drawing, in the units the marks are measured in. */
export const DESK_CARD_SIZE = { width: 300, height: 168 }

/** Room for a name at the top of a pane, in pixels. */
const TITLE_ROOM = 22

const NO_CLASSES: ReadonlyArray<AssetClass> = []

type DeskDrawingProps = {
  layout: TerminalLayout
  /** What the desk trades. Decides the colour of its main panel. */
  classes?: ReadonlyArray<AssetClass>
  /** Keeps the same desk looking the same everywhere. */
  seed?: string
  className?: string
}

const TONES = {
  up: 'var(--up)',
  down: 'var(--down)',
} as const

function Panes({
  panes,
  classes,
}: {
  panes: Array<DrawnPane>
  classes: ReadonlyArray<AssetClass>
}) {
  const hue = deskHue(classes)
  return panes.map((pane, i) => {
    const ink = pane.loud ? hue.ink : 'var(--quiet)'
    return (
      <g key={i}>
        <rect
          x={pane.x}
          y={pane.y}
          width={pane.width}
          height={pane.height}
          rx={pane.radius}
          fill={pane.loud ? hue.fill : 'var(--raised)'}
        />
        <g opacity={pane.loud ? 1 : 0.62}>
          {pane.marks.map((mark, k) =>
            mark.d ? (
              <path
                key={k}
                d={mark.d}
                fill={mark.tone === 'ink' ? ink : TONES[mark.tone]}
                opacity={mark.opacity}
              />
            ) : null,
          )}
        </g>
      </g>
    )
  })
}

/** A desk on a card: one ratio, no words. */
export const DeskDrawing = memo(function DeskDrawing({
  layout,
  classes = NO_CLASSES,
  seed,
  className,
}: DeskDrawingProps) {
  const panes = useMemo(
    () => drawDesk(layout, { ...DESK_CARD_SIZE, ...(seed ? { seed } : {}) }),
    [layout, seed],
  )
  return (
    <svg
      viewBox={`0 0 ${DESK_CARD_SIZE.width} ${DESK_CARD_SIZE.height}`}
      className={cn('block h-auto w-full', className)}
      aria-hidden
    >
      <Panes panes={panes} classes={classes} />
    </svg>
  )
})

/** A desk that fills its box, with every panel named. */
export const NamedDeskDrawing = memo(function NamedDeskDrawing({
  layout,
  classes = NO_CLASSES,
  seed,
  className,
}: DeskDrawingProps) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  )
  const observer = useRef<ResizeObserver | null>(null)
  const names = usePaneNames()

  const measure = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    const read = () => {
      const width = Math.round(el.clientWidth)
      const height = Math.round(el.clientHeight)
      setSize((was) =>
        was?.width === width && was.height === height ? was : { width, height },
      )
    }
    read()
    observer.current = new ResizeObserver(read)
    observer.current.observe(el)
  }, [])

  const panes = useMemo(() => {
    if (!size || size.width === 0 || size.height === 0) return []
    const scale = Math.min(
      2.1,
      Math.max(
        1,
        Math.min(
          size.width / DESK_CARD_SIZE.width,
          size.height / DESK_CARD_SIZE.height,
        ) * 0.8,
      ),
    )
    return drawDesk(layout, {
      ...size,
      scale,
      gap: scale > 1.5 ? 8 : 5,
      titleRoom: TITLE_ROOM,
      ...(seed ? { seed } : {}),
    })
  }, [layout, seed, size])

  return (
    <div ref={measure} className={cn('relative overflow-hidden', className)}>
      {size ? (
        <svg
          width={size.width}
          height={size.height}
          className="absolute inset-0 block"
          aria-hidden
        >
          <Panes panes={panes} classes={classes} />
        </svg>
      ) : null}
      {panes.map((pane, i) =>
        pane.height < 24 ? null : (
          <p
            key={i}
            className="absolute flex h-[33px] items-center gap-3 overflow-hidden px-2.5 font-display text-[13px] font-semibold tracking-[-0.03em] whitespace-nowrap"
            style={{
              left: pane.x,
              top: pane.y,
              width: pane.width,
              height: Math.min(33, pane.height),
              color: pane.loud ? deskHue(classes).ink : undefined,
            }}
          >
            {pane.types.map((type, k) => (
              <span
                key={`${type}-${k}`}
                className={cn(
                  'truncate',
                  k > 0 && (pane.loud ? 'opacity-70' : 'text-muted-foreground'),
                )}
              >
                {names(type).name}
              </span>
            ))}
          </p>
        ),
      )}
    </div>
  )
})
