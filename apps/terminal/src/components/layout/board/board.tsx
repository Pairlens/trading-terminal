// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The board: every column, title row, line and panel, side by side in one
 * element and placed by `geometry.ts`.
 *
 * It is flat so that rearranging never takes a panel down. While one is in
 * your hand the board is drawn as it would be if you let go now, at its real
 * sizes, with a gap of the move's own colour where the panel will land; the
 * other panels slide out of the way because their numbers changed, and for no
 * other reason.
 *
 * React draws this once per place you pass over. What follows the pointer in
 * between belongs to `Hand`, and what flies in at the end to `landPanel`.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui/lib/utils'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import { CellFrame } from './cell-frame'
import { Gap } from './gap'
import {
  NAME_HELD,
  NAME_PAD,
  OWN_TITLE,
  columnColor,
  placeBoard,
} from './geometry'
import { Hand, preview } from './hand'
import { landPanel, settleName, thud } from './land'
import { PaneBox } from './pane-box'
import { useLetters, usePaneName } from './pane-name'
import { Seams, Shares } from './seams'
import type { PointerEvent, ReactNode } from 'react'
import type { HandEnv, Held, Landing } from './hand'
import type { Pull } from './seams'
import type { TerminalLayout } from '@/lib/layout/types'
import { useTabFaces } from '@/components/web-panel/use-tab-faces'
import { hush } from '@/lib/messages'
import { MOVED_MESSAGE, useLayout } from '@/lib/layout/context'
import { usePaneRegistry } from '@/lib/layout/pane-registry'

const allPanes = (layout: TerminalLayout) =>
  layout.columns.flatMap((column) => column.cells.flatMap((cell) => cell.panes))

const openPanes = (layout: TerminalLayout) =>
  layout.columns.flatMap((column) =>
    column.cells.flatMap((cell) => cell.panes[cell.activeTabIndex]?.id ?? []),
  )

/**
 * What the last board measured. Every page has its board in the same place, so
 * the next one is nearly always this big too. Starting from it, its panels are
 * laid out once: from nothing they are all drawn in a box of no size first,
 * which is work to undo, and some pick their small version on it.
 */
let lastSize: { w: number; h: number } | null = null

/** The board's own size, followed. */
function useSize(
  surface: React.RefObject<HTMLElement | null>,
  still: () => void,
) {
  const [size, setSize] = useState(lastSize)
  useLayoutEffect(() => {
    const element = surface.current
    if (!element) return
    const read = () => {
      const next = { w: element.clientWidth, h: element.clientHeight }
      lastSize = next
      still()
      setSize((was) =>
        was && was.w === next.w && was.h === next.h ? was : next,
      )
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(element)
    return () => watch.disconnect()
  }, [surface, still])
  return size
}

/**
 * The order panels are written in the page: the one they were added in, and
 * never another. Moving an element in the page loses its scroll and reloads
 * what it embeds, which is exactly what this board is built to avoid.
 */
function useOrder(ids: ReadonlyArray<string>): ReadonlyArray<string> {
  const order = useRef<Array<string>>([])
  const known = new Set(ids)
  const kept = order.current.filter((id) => known.has(id))
  const there = new Set(kept)
  order.current = [...kept, ...ids.filter((id) => !there.has(id))]
  return order.current
}

export function Board() {
  const { layout, dispatch, movePanes, board: door } = useLayout()
  const defs = usePaneRegistry().getDefinitions()
  const nameOf = usePaneName()

  const surface = useRef<HTMLDivElement>(null)

  // Follow, do not ease: for as long as something is being resized.
  const resting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const still = useCallback(() => {
    const element = surface.current
    if (!element) return
    element.dataset.still = ''
    clearTimeout(resting.current)
    resting.current = setTimeout(() => delete element.dataset.still, 120)
  }, [])
  useEffect(() => () => clearTimeout(resting.current), [])

  const size = useSize(surface, still)
  const [natural, setNatural] = useState<ReadonlyMap<string, number>>(new Map())
  const onNatural = useCallback(
    (paneId: string, height: number) => {
      setNatural((was) => {
        if (was.get(paneId) === height) return was
        still()
        return new Map(was).set(paneId, height)
      })
    },
    [still],
  )

  const [held, setHeld] = useState<Held | null>(null)
  const [landing, setLanding] = useState<Landing | null>(null)
  const [pull, setPull] = useState<Pull | null>(null)
  const onPull = useCallback(
    (next: Pull | null) => {
      still()
      setPull(next)
    },
    [still],
  )

  // The board as it is, and as it is shown: with a size being pulled, or with
  // the panel in the hand already in its place.
  const shown = useMemo(
    () => (held ? preview(layout, held) : (pull?.layout ?? layout)),
    [held, layout, pull],
  )
  const room = size ?? { w: 0, h: 0 }
  const rest = useMemo(
    () => placeBoard(layout, room, defs, natural),

    [layout, room.w, room.h, defs, natural],
  )
  const board = useMemo(
    () => (shown === layout ? rest : placeBoard(shown, room, defs, natural)),

    [shown, layout, rest, room.w, room.h, defs, natural],
  )

  const panes = useMemo(() => {
    const list = allPanes(layout)
    return held?.fresh ? [...list, ...held.panes] : list
  }, [layout, held?.fresh, held?.panes])
  const faces = useTabFaces(panes)
  const letters = useLetters(panes, nameOf, faces)

  // ── The hand ────────────────────────────────────────────────────

  const env = useRef<HandEnv>(null as unknown as HandEnv)
  env.current = { layout, board: rest, size: room, letters, defs, natural }
  const act = useRef({ dispatch, movePanes })
  act.current = { dispatch, movePanes }

  const [hand] = useState(
    () =>
      new Hand({
        env: () => env.current,
        surface: () => surface.current,
        onHeld: setHeld,
        onOpenTab: (cellId, tabIndex) =>
          act.current.dispatch({ type: 'SET_ACTIVE_TAB', cellId, tabIndex }),
        onPlace: (was, target, how) => {
          act.current.movePanes({
            panes: was.panes,
            lead: was.hold.lead,
            target,
            ids: was.ids,
            fresh: was.fresh,
          })
          setLanding(how)
        },
        onReturn: (was, how) => setLanding(was.fresh ? null : how),
      }),
  )
  useEffect(() => () => hand.dispose(), [hand])

  // Whoever adds a panel hands it over here.
  useEffect(() => {
    door.current = { take: (...fresh) => hand.pickFresh(...fresh) }
    return () => {
      door.current = null
    }
  }, [door, hand])

  const holding = held !== null
  const refocus = useRef<string | null>(null)
  useEffect(() => {
    if (!holding) return
    // The message about the last move is in the way of this one's keys.
    hush(MOVED_MESSAGE)
    document.body.classList.add('is-dragging-pane')
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (hand.held?.keys) refocus.current = hand.held.hold.lead
      if (!hand.key(event)) return
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.body.classList.remove('is-dragging-pane')
      window.removeEventListener('keydown', onKey, true)
    }
  }, [holding, hand])

  // ── Landing ─────────────────────────────────────────────────────

  const placedBoard = useRef(board)
  placedBoard.current = board
  useLayoutEffect(() => {
    const element = surface.current
    if (!landing || !element) return
    const { paneId, target, from } = landing
    if (target?.zone === 'tab') {
      const name = element.querySelector<HTMLElement>(
        `[data-name="${CSS.escape(paneId)}"]`,
      )
      if (name) settleName(name, element, from)
      setLanding(null)
      return
    }
    const place = placedBoard.current.cellOf(paneId)
    const panel = element.querySelector<HTMLElement>(
      `[data-pane-id="${CSS.escape(paneId)}"]`,
    )
    if (!place || !panel) {
      setLanding(null)
      return
    }
    return landPanel(panel, place, landing, {
      onHit: () => thud(element, place, paneId),
      onRest: () => setLanding(null),
    })
  }, [landing])

  // With the keyboard, the panel you moved is still the one you are on.
  useEffect(() => {
    const paneId = refocus.current
    if (holding || landing || !paneId) return
    refocus.current = null
    const id = CSS.escape(paneId)
    surface.current
      ?.querySelector<HTMLElement>(`[data-name="${id}"], [data-grip="${id}"]`)
      ?.focus()
  }, [holding, landing])

  // ── Drawing it ──────────────────────────────────────────────────

  const [slots, setSlots] = useState<ReadonlyMap<string, HTMLElement>>(
    new Map(),
  )
  const slotRef = useCallback((cellId: string, element: HTMLElement | null) => {
    setSlots((was) => {
      if ((was.get(cellId) ?? null) === element) return was
      const next = new Map(was)
      if (element) next.set(cellId, element)
      else next.delete(cellId)
      return next
    })
  }, [])

  const inRow = held?.target?.zone === 'tab'
  const lead = held?.hold.lead
  const order = useOrder(panes.map((pane) => pane.id))

  // What was on screen when you picked it up stays there, covered or not, so
  // passing over a place never costs the panel in it.
  const mounted = new Set([
    ...openPanes(shown),
    ...(held ? openPanes(layout) : []),
    ...(lead ? [lead] : []),
  ])
  const open = new Set(openPanes(shown))

  const paneById = new Map(panes.map((pane) => [pane.id, pane]))
  const framed = new Set<string>()
  const items: Array<ReactNode> = []
  for (const id of order) {
    const pane = paneById.get(id)
    if (!pane) continue
    const placed = board.cellOf(id)

    // A title row goes right before the first of its panels, so going through
    // the page with the keyboard reads each one after its own name.
    if (placed && !framed.has(placed.cell.id)) {
      framed.add(placed.cell.id)
      const ours = held?.hold.paneIds.some((mine) =>
        placed.cell.panes.some((entry) => entry.id === mine),
      )
      const alone = ours && held?.panes.length === placed.cell.panes.length
      const flying =
        landing !== null &&
        placed.cell.panes.length === 1 &&
        placed.cell.panes[0].id === landing.paneId
      items.push(
        <CellFrame
          key={`row-${placed.cell.id}-${id}`}
          placed={placed}
          letters={letters}
          faces={faces}
          hand={hand}
          held={ours ? held : null}
          empty={Boolean(alone && !inRow) || flying}
          slotRef={slotRef}
        />,
      )
    }
    if (!mounted.has(id)) continue

    const mine = id === lead
    const inHand = mine && held !== null && !inRow
    const lands = landing?.paneId === id
    const at = placed ?? rest.cellOf(id)
    if (!inHand && !at) continue
    items.push(
      <PaneBox
        key={id}
        pane={pane}
        cell={inHand ? null : (at?.cell ?? null)}
        rect={inHand ? held.box : (at ?? held!.box)}
        head={inHand ? 'none' : (at?.head ?? 'none')}
        ownTitle={OWN_TITLE.has(pane.type)}
        fit={!inHand && (at?.fit ?? false)}
        air={
          inHand
            ? held.panes.length > 1
              ? 'many'
              : 'one'
            : lands
              ? 'one'
              : null
        }
        others={
          inHand
            ? held.panes
                .filter((entry) => entry.id !== id)
                .map((entry) => `, ${nameOf(entry.type)}`)
                .join('')
            : ''
        }
        behind={!inHand && !open.has(id)}
        fresh={mine && inRow && held !== null && held.out}
        headerSlot={
          !inHand && !lands && at ? (slots.get(at.cell.id) ?? null) : null
        }
        hand={hand}
        onNatural={onNatural}
      />,
    )
  }
  for (const placed of board.cells) {
    if (framed.has(placed.cell.id)) continue
    items.push(
      <CellFrame
        key={`row-${placed.cell.id}`}
        placed={placed}
        letters={letters}
        faces={faces}
        hand={hand}
        held={null}
        empty={false}
        slotRef={slotRef}
      />,
    )
  }

  const dragging = held !== null && !inRow

  return (
    <div
      ref={surface}
      className="board relative isolate min-h-0 min-w-0 flex-1"
      data-lit-host=""
      data-moving={dragging ? '' : undefined}
      onPointerOver={showEnds}
      onPointerLeave={showEnds}
    >
      {size && (
        <>
          {[...board.columns]
            .sort((a, b) => (a.column.id < b.column.id ? -1 : 1))
            .map((column) => (
              <div
                key={column.column.id}
                id={`card-${column.column.id}`}
                className="board-card rounded-board bg-card"
                style={{
                  left: column.x,
                  top: column.y,
                  width: column.w,
                  height: column.h,
                  background: columnColor(column.column),
                }}
              />
            ))}
          {items}
          <Seams
            board={board}
            layout={layout}
            size={room}
            pull={pull}
            onPull={onPull}
            dispatch={dispatch}
          />
          <Gap held={held} landing={landing} board={board} size={room} />
          {held && inRow && (
            <div
              data-held-name=""
              data-out={held.out ? '' : undefined}
              aria-hidden
              className="board-held-name"
              style={{
                width:
                  (letters.get(held.hold.lead) ?? 60) + NAME_PAD + NAME_HELD,
              }}
            >
              {nameOf(held.panes[0].type)}
            </div>
          )}
          {pull && <Shares board={board} pull={pull} />}
        </>
      )}
      {held && <HandKeys held={held} />}
      <HandWords held={held} nameOf={nameOf} />
      {(held || pull) && <Shield pull={pull} />}
    </div>
  )
}

/**
 * The close and the grip show for the panel the pointer is in, wherever in it.
 * A trader's pointer is already inside a panel reading it, so the handle lights
 * before they think about moving it. Written on the element rather than kept
 * in state: crossing from one panel to the next should not draw the board.
 */
function showEnds(event: PointerEvent<HTMLDivElement>): void {
  const target = event.target as HTMLElement
  const cellId =
    event.type === 'pointerleave'
      ? undefined
      : (target.closest<HTMLElement>('[data-in-cell]')?.dataset.inCell ??
        target.closest<HTMLElement>('[data-cell]')?.dataset.cell)
  for (const frame of event.currentTarget.querySelectorAll<HTMLElement>(
    ':scope > [data-cell]',
  )) {
    if (frame.dataset.cell === cellId) frame.dataset.over = ''
    else delete frame.dataset.over
  }
}

/**
 * Nothing under the pointer takes it while you hold something: an embedded
 * page would swallow the movement, and a chart would start a drawing. It is
 * also what hides the desktop app's own web views for as long as it lasts.
 */
function Shield({ pull }: { pull: Pull | null }) {
  return createPortal(
    <div
      data-slot="drag-overlay"
      aria-hidden
      className={cn(
        'fixed inset-0 z-40',
        pull?.kind === 'column' && 'cursor-ew-resize',
        pull?.kind === 'row' && 'cursor-ns-resize',
      )}
    />,
    document.body,
  )
}

/** What the keyboard does while you hold it. */
function HandKeys({ held }: { held: Held }) {
  const { t } = useTranslation()
  return (
    <div aria-hidden className="board-keys">
      {held.sticky && !held.keys && <span>{t('layout.clickToPlace')}</span>}
      {(held.keys || held.sticky) && (
        <span className="flex items-center gap-1.5">
          <Kbd>
            <ArrowUp strokeWidth={2.5} />
          </Kbd>
          <Kbd>
            <ArrowDown strokeWidth={2.5} />
          </Kbd>
          {t('layout.hand.move')}
        </span>
      )}
      {held.keys && (
        <span className="flex items-center gap-1.5">
          <Kbd>{t('layout.hand.space')}</Kbd>
          {t('layout.hand.drop')}
        </span>
      )}
      <span className="flex items-center gap-1.5">
        <Kbd>Esc</Kbd>
        {t('layout.hand.cancel')}
      </span>
    </div>
  )
}

const SAID = {
  tab: 'layout.dnd.dropTabHere',
  center: 'layout.dnd.dropStackTab',
  top: 'layout.dnd.dropSplitAbove',
  bottom: 'layout.dnd.dropSplitBelow',
  left: 'layout.dnd.dropNewColumn',
  right: 'layout.dnd.dropNewColumn',
}

/** The same, for whoever cannot see the board. */
function HandWords({
  held,
  nameOf,
}: {
  held: Held | null
  nameOf: (type: string) => string
}) {
  const { t } = useTranslation()
  const said = !held
    ? ''
    : held.turn === 0
      ? t('layout.dnd.pickedUp', { pane: nameOf(held.panes[0].type) })
      : held.target
        ? t(SAID[held.target.zone])
        : t('layout.dnd.noDropTarget')
  return (
    <p role="status" className="sr-only">
      {said}
    </p>
  )
}
