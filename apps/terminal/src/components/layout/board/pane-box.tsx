// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One panel, wherever it is.
 *
 * The same element from the moment it is added until it is closed: in a cell,
 * behind a tab, in your hand, landing. Only its place changes, so a chart
 * keeps its zoom, a list its scroll and a web page its session while the board
 * is rearranged around them.
 *
 * The outer box eases to a new place and the inner one already has the final
 * size, so what is in it is laid out once per move and never per frame.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@pairlens/ui/lib/utils'
import { LayoutPaneRenderer } from '../layout-pane-renderer'
import {
  PaneHeaderSlotProvider,
  PaneTitleSlotProvider,
} from '../pane-header-slot'
import { grabWith } from './cell-frame'
import { HEAD_GAP, HEAD_HEIGHT, headSpace } from './geometry'
import { PaneMenu } from './pane-menu'
import { usePaneName } from './pane-name'
import type { Hand } from './hand'
import type { CSSProperties } from 'react'
import type { HeadKind, Rect } from './geometry'
import type { LayoutCell, PaneInstance } from '@/lib/layout/types'
import { PaneShownProvider } from '@/components/panes/notice-voice'

type PaneBoxProps = {
  pane: PaneInstance
  /** The cell it is in. In the hand it is in none. */
  cell: LayoutCell | null
  rect: Rect
  head: HeadKind
  /** Whether it names itself, wherever it is. */
  ownTitle: boolean
  /** Sized by what is in it: the box is measured and may scroll. */
  fit: boolean
  /** Off the board, in the hand or on its way down. */
  air: 'one' | 'many' | null
  /** Said after its name while several are held together. */
  others: string
  /** Mounted, but another tab is on top. */
  behind: boolean
  /** Its content is showing up where a name in the hand will drop it. */
  fresh: boolean
  /** Where its trailing metric goes, when a row has a place for it. */
  headerSlot: HTMLElement | null
  hand: Hand
  onNatural: (paneId: string, height: number) => void
}

/** Between a title the pane draws itself and what is under it, in pixels. */
const OWN_TITLE_GAP = 6

export const PaneBox = memo(function PaneBox({
  pane,
  cell,
  rect,
  head,
  ownTitle,
  fit,
  air,
  others,
  behind,
  fresh,
  headerSlot,
  hand,
  onNatural,
}: PaneBoxProps) {
  const nameOf = usePaneName()
  const label = nameOf(pane.type)
  const tabbed = head === 'tabs'
  // In the hand it carries a small title of its own, in the very place the
  // row's title takes over once it is down.
  const titled = air !== null && !ownTitle && !tabbed
  const space = titled ? HEAD_HEIGHT.name + HEAD_GAP : headSpace(head)

  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null)
  const title = useMemo(
    () => ({
      el: ownTitle ? titleSlot : null,
      grab: ownTitle ? { onPointerDown: grabWith(hand, pane.id) } : {},
      tabbed,
    }),
    [ownTitle, titleSlot, hand, pane.id, tabbed],
  )

  // What a content-sized panel would take if it could, the title it draws
  // itself included.
  const content = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = content.current
    if (!fit || air || !element) return
    const height = (node: HTMLElement) => node.getBoundingClientRect().height
    const watch = new ResizeObserver(() =>
      onNatural(
        pane.id,
        Math.ceil(
          height(element) + (titleSlot ? height(titleSlot) + OWN_TITLE_GAP : 0),
        ),
      ),
    )
    watch.observe(element)
    if (titleSlot) watch.observe(titleSlot)
    return () => watch.disconnect()
  }, [fit, air, onNatural, pane.id, titleSlot])

  const solo = cell !== null && !tabbed && !air
  const ownRow = ownTitle && (
    <div
      data-lit-head={solo ? '' : undefined}
      data-message-home={solo ? `pane:${pane.type}` : undefined}
      className={cn('flex shrink-0', solo && 'pr-12')}
      onPointerDown={solo ? grabWith(hand, pane.id) : undefined}
    >
      <span
        ref={setTitleSlot}
        className="peer/title flex min-w-0 flex-1 empty:hidden"
      />
      {/* Its plain name, only until it has something to say. */}
      {!tabbed && (
        <span className="hidden cursor-grab truncate text-[12.5px] leading-5 font-medium select-none peer-empty/title:block">
          {label}
        </span>
      )}
    </div>
  )

  return (
    <section
      id={`pane-${pane.id}`}
      data-pane-id={pane.id}
      data-pane-type={pane.type}
      data-in-cell={cell?.id}
      data-air={air ?? undefined}
      data-behind={behind && !air ? '' : undefined}
      data-fresh={fresh ? '' : undefined}
      role={tabbed && !air ? 'tabpanel' : undefined}
      aria-label={label}
      className="board-pane"
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
    >
      <div
        className="board-pane-in flex flex-col"
        style={
          {
            width: rect.w,
            height: rect.h,
            paddingTop: space,
            // For a panel sized by its content that has something to fit in
            // whatever the column could give it.
            '--pane-room': `${rect.h - space}px`,
          } as CSSProperties
        }
      >
        {titled && (
          <div className="board-pane-title absolute inset-x-0 top-0 h-5 truncate text-[12.5px] leading-5 font-medium tracking-[-0.005em]">
            {label}
            <span className="text-muted-foreground">{others}</span>
          </div>
        )}
        {ownRow && <PaneMenu pane={pane} cell={cell} render={ownRow} />}
        <div
          className={cn(
            '@container/pane -mx-(--pane-bleed) min-h-0 flex-1 px-(--pane-bleed)',
            fit && !air ? 'overflow-y-auto' : 'flex flex-col overflow-hidden',
          )}
          style={ownTitle ? { marginTop: OWN_TITLE_GAP } : undefined}
          onPointerDown={
            head === 'none' && cell ? grabWith(hand, pane.id) : undefined
          }
        >
          <div
            ref={content}
            className={
              fit && !air
                ? 'board-fit flow-root'
                : 'flex min-h-0 flex-1 flex-col'
            }
          >
            <PaneTitleSlotProvider value={title}>
              <PaneHeaderSlotProvider value={behind ? null : headerSlot}>
                <PaneShownProvider value={!behind}>
                  <PaneContent
                    type={pane.type}
                    paneId={pane.id}
                    overrides={pane.overrides}
                  />
                </PaneShownProvider>
              </PaneHeaderSlotProvider>
            </PaneTitleSlotProvider>
          </div>
        </div>
      </div>
    </section>
  )
})

/** Moving a panel does not render what is in it. */
const PaneContent = memo(LayoutPaneRenderer)
