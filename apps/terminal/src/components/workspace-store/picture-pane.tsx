// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One panel in a picture of a board: its title row, and the real panel under
 * it. Until that one has something to show, and for good when it cannot (no
 * key, no account, only in the desktop app), the drawing of it stays.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react'

import { cn } from '@pairlens/ui/lib/utils'

import type { PlacedCell } from '@/components/layout/board/geometry'
import type { DeskHue } from '@/lib/workspace-store/desk-hue'
import type { PaneNames } from '@/hooks/use-pane-names'
import type { CSSProperties } from 'react'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import {
  HEAD_GAP,
  HEAD_HEIGHT,
  headSpace,
} from '@/components/layout/board/geometry'
import { LayoutPaneRenderer } from '@/components/layout/layout-pane-renderer'
import {
  PaneHeaderSlotProvider,
  PaneTitleSlotProvider,
} from '@/components/layout/pane-header-slot'
import { PaneShownProvider } from '@/components/panes/notice-voice'
import { drawPane } from '@/lib/workspace-store/desk-drawing'

/** What a panel wears while everything in it is still to come. */
const STARTING = '[data-phase="switching"], [data-phase="loading"]'

/** And while a part of it is. The hold button always has a hidden one ready. */
const WAITING =
  '[data-slot="skeleton"], .skeleton-shimmer, .animate-pulse, .animate-spin:not([data-ob-state] *), [aria-busy="true"]'

/** A note in the place of the panel: no key, no account, nothing listed. */
const NOTE = '.pane-notice, [data-pane-empty]'

/** Words enough to be worth showing while a last row or two still arrives. */
const ENOUGH = 120
const ENOUGH_AFTER_MS = 1500

type PaneState = 'waiting' | 'filling' | 'shown' | 'refused'

function stateOf(pane: HTMLElement): PaneState {
  const words = pane.textContent?.trim().length ?? 0
  const note = pane.querySelector<HTMLElement>(NOTE)
  // One in a corner of a full panel is part of what it shows.
  if (
    note &&
    (note.offsetHeight > pane.offsetHeight / 2 ||
      (note.textContent?.trim().length ?? 0) > words / 2)
  ) {
    return 'refused'
  }
  if (pane.querySelector(STARTING)) return 'waiting'
  if (pane.querySelector(WAITING)) return words > ENOUGH ? 'filling' : 'waiting'
  return words > 0 || pane.querySelector('canvas, svg, img')
    ? 'shown'
    : 'waiting'
}

/** Reads the panel's own markup, so no panel has to know about pictures. */
function usePaneState(mounted: boolean) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [state, setState] = useState<PaneState>('waiting')
  const shown = state === 'shown'
  useEffect(() => {
    if (!el || !mounted || shown) return
    let frame = 0
    const read = () => {
      frame = 0
      setState(stateOf(el))
    }
    const soon = () => {
      frame ||= requestAnimationFrame(read)
    }
    const watch = new MutationObserver(soon)
    watch.observe(el, {
      attributes: true,
      attributeFilter: ['class', 'data-phase', 'aria-busy'],
      childList: true,
      subtree: true,
      characterData: true,
    })
    soon()
    return () => {
      watch.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [el, mounted, shown])
  // A list where one exchange never answers would stay a drawing for good.
  useEffect(() => {
    if (state !== 'filling') return
    const timer = setTimeout(() => setState('shown'), ENOUGH_AFTER_MS)
    return () => clearTimeout(timer)
  }, [state])
  return [state, setEl] as const
}

export const PicturePane = memo(function PicturePane({
  placed,
  mounted,
  loud,
  hue,
  names,
  scale,
  onNatural,
}: {
  placed: PlacedCell
  /** Its turn has come. */
  mounted: boolean
  loud: boolean
  hue: DeskHue
  names: PaneNames
  /** How much smaller the whole board is drawn: the marks make up for it. */
  scale: number
  onNatural: (paneId: string, height: number) => void
}) {
  const { cell, head, fit, body } = placed
  const pane = cell.panes[cell.activeTabIndex]
  const [state, stateRef] = usePaneState(mounted)
  const [aside, setAside] = useState<HTMLElement | null>(null)
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null)
  const own = head === 'own'
  const tabbed = head === 'tabs'
  const title = useMemo(
    () => ({ el: own ? titleSlot : null, grab: {}, tabbed }),
    [own, titleSlot, tabbed],
  )

  // Sized by what is in it. Not by its rectangle on screen: that one is
  // already the size of the picture.
  const content = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = content.current
    if (!fit || !mounted || !element) return
    const watch = new ResizeObserver(() => {
      const height =
        element.offsetHeight +
        (titleSlot ? titleSlot.offsetHeight + HEAD_GAP : 0)
      if (element.offsetHeight > 0) onNatural(pane.id, height)
    })
    watch.observe(element)
    if (titleSlot) watch.observe(titleSlot)
    return () => watch.disconnect()
  }, [fit, mounted, onNatural, pane.id, titleSlot])

  const shown = state === 'shown'

  return (
    <>
      {tabbed || head === 'name' ? (
        <div
          className="absolute flex items-center gap-2 overflow-hidden"
          style={{
            left: placed.x,
            top: placed.y,
            width: placed.w,
            height: HEAD_HEIGHT[head],
          }}
        >
          {cell.panes.map((one, i) => (
            <span
              key={one.id}
              className={cn(
                'min-w-0 truncate',
                tabbed
                  ? cn(PICK, i === cell.activeTabIndex && PICK_ON)
                  : 'text-[12.5px] leading-5 font-medium tracking-[-0.005em]',
              )}
            >
              {names(one.type).name}
            </span>
          ))}
          <span className="flex-1" />
          <span
            ref={setAside}
            className={cn(
              'flex min-w-0 shrink-[9999] items-center gap-2 overflow-hidden transition-opacity duration-200',
              !shown && 'opacity-0',
            )}
          />
        </div>
      ) : null}
      <Sketch
        type={pane.type}
        seed={pane.id}
        rect={body}
        loud={loud}
        hue={hue}
        scale={scale}
        gone={shown}
      />
      <section
        data-pane-type={pane.type}
        className={cn(
          'board-pane absolute transition-opacity duration-300',
          !shown && 'opacity-0',
        )}
        style={{
          left: body.x,
          top: body.y,
          width: body.w,
          height: body.h,
        }}
      >
        <div
          ref={stateRef}
          className="flex h-full flex-col"
          style={
            {
              '--pane-room': `${placed.h - headSpace(head)}px`,
            } as CSSProperties
          }
        >
          {own ? (
            <span
              ref={setTitleSlot}
              className="flex min-w-0 shrink-0 pr-12 empty:hidden"
            />
          ) : null}
          <div
            className={cn(
              '@container/pane -mx-(--pane-bleed) min-h-0 flex-1 px-(--pane-bleed)',
              'flex flex-col overflow-hidden',
            )}
            style={own ? { marginTop: HEAD_GAP } : undefined}
          >
            <div
              ref={content}
              className={
                fit
                  ? 'board-fit flow-root shrink-0'
                  : 'flex min-h-0 flex-1 flex-col'
              }
            >
              {mounted ? (
                <PaneTitleSlotProvider value={title}>
                  <PaneHeaderSlotProvider value={aside}>
                    {/* Its button is not the one another panel leaves to it. */}
                    <PaneShownProvider value={false}>
                      <LayoutPaneRenderer
                        type={pane.type}
                        paneId={pane.id}
                        {...(pane.overrides
                          ? { overrides: pane.overrides }
                          : {})}
                      />
                    </PaneShownProvider>
                  </PaneHeaderSlotProvider>
                </PaneTitleSlotProvider>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </>
  )
})

const TONES = { up: 'var(--up)', down: 'var(--down)' } as const

/** The panel as the miniature draws it, in the place the real one will take. */
const Sketch = memo(function Sketch({
  type,
  seed,
  rect,
  loud,
  hue,
  scale,
  gone,
}: {
  type: string
  seed: string
  rect: PlacedCell['body']
  loud: boolean
  hue: DeskHue
  scale: number
  gone: boolean
}) {
  const { w, h } = rect
  const marks = useMemo(
    () => drawPane(type, { width: w, height: h, scale: 1.9 / scale }, seed),
    [type, w, h, scale, seed],
  )
  const ink = loud ? hue.ink : 'var(--quiet)'
  return (
    <svg
      width={w}
      height={h}
      className={cn(
        'absolute rounded-xl transition-opacity duration-300',
        gone && 'opacity-0',
      )}
      style={{
        left: rect.x,
        top: rect.y,
        background: loud ? hue.fill : 'var(--raised)',
      }}
    >
      <g opacity={loud ? 1 : 0.62}>
        {marks.map((mark, i) =>
          mark.d ? (
            <path
              key={i}
              d={mark.d}
              fill={mark.tone === 'ink' ? ink : TONES[mark.tone]}
              opacity={mark.opacity}
            />
          ) : null,
        )}
      </g>
    </svg>
  )
})
