// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A panel in your hand: from picking it up to letting it go.
 *
 * Plain DOM, one animation frame loop and two springs. React only hears about
 * it when the PLACE changes, which is a few times per move; everything the
 * pointer does in between is written straight onto the element, so rearranging
 * the board costs the same whether it streams one market or twelve.
 *
 * A panel is picked up by its title. A wide one is redrawn at a size you can
 * still read in your hand. A name in a row of tabs first slides along the row,
 * and comes out as a panel when you pull it away.
 */
import { NAME_HELD, NAME_PAD, placeBoard, placeNames } from './geometry'
import { everyPlace, findPlace, nextPlace } from './find-place'
import type { Holding } from './find-place'
import type { PlacedBoard, PlacedCell, Rect } from './geometry'
import type { DropTarget } from '@/lib/layout/moves'
import type {
  PaneDefinition,
  PaneInstance,
  TerminalLayout,
} from '@/lib/layout/types'
import { putPanes, sameTarget } from '@/lib/layout/moves'
import { layoutId } from '@/lib/layout/utils'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** What a panel measures in your hand, at most. */
const HAND = { w: 330, h: 220 }
/** A panel that was never on the board comes at this size. */
const FRESH = { w: 300, h: 250 }

export type Held = {
  hold: Holding
  panes: Array<PaneInstance>
  /**
   * What the cell and the column it may open are called, from the start. The
   * gap you see is already the cell it will be, so letting go moves nothing.
   */
  ids: { cellId: string; columnId: string }
  /** From the list: it was not on the board before. */
  fresh: boolean
  /** Taken by its name, out of a row of several. */
  tab: boolean
  /** Moved with the arrows. */
  keys: boolean
  /** Stays in the hand until you click a place. */
  sticky: boolean
  target: DropTarget | null
  /** It has been over another place, so its own one is somewhere to go back to. */
  left: boolean
  /** It has left the row it came from. */
  out: boolean
  /** Counts places, so the same picture can play again for the next one. */
  turn: number
  /** The panel in the hand, as it is laid out before the hand shrinks it. */
  box: Rect
  home: PlacedCell | null
}

/** Where it was in the hand when you let go. The landing starts there. */
export type Landing = {
  paneId: string
  target: DropTarget | null
  from: { cx: number; cy: number; w: number; h: number; r: number; vx: number }
  thud: boolean
}

export type HandEnv = {
  layout: TerminalLayout
  board: PlacedBoard
  size: { w: number; h: number }
  letters: ReadonlyMap<string, number>
  defs: Record<string, PaneDefinition>
  natural: ReadonlyMap<string, number>
}

type HandHost = {
  env: () => HandEnv
  surface: () => HTMLElement | null
  onHeld: (held: Held | null) => void
  onOpenTab: (cellId: string, tabIndex: number) => void
  /** Let go over a place. */
  onPlace: (held: Held, target: DropTarget, landing: Landing | null) => void
  /** Let go over nothing: it goes back, or a new one is never added. */
  onReturn: (held: Held, landing: Landing | null) => void
}

const newIds = () => ({ cellId: layoutId(), columnId: layoutId() })

const clamp = (value: number, least: number, most: number) =>
  Math.max(least, Math.min(most, value))

/** The board with the panel already in the place it is over. */
export function preview(layout: TerminalLayout, held: Held): TerminalLayout {
  return held.target
    ? putPanes(layout, held.panes, held.target, held.hold.lead, held.ids)
    : layout
}

export class Hand {
  held: Held | null = null
  private to = { x: 0, y: 0 }
  private now = { x: 0, y: 0, r: 0, k: 1, vx: 0, vk: 0 }
  /** Where in the panel you hold it, and where that was on the board. */
  private grip = { x: 0, y: 0, x0: 0, y0: 0 }
  private smallest = 1
  private frame = 0
  private wait: ReturnType<typeof setTimeout> | undefined
  private next: DropTarget | null = null
  private quiet: (() => void) | null = null

  constructor(private host: HandHost) {}

  // ── Picking up ────────────────────────────────────────────────────

  /**
   * A press that turns into a drag once the pointer has really moved. By a
   * name in a row it is that tab; by the rest of the row, or the grip, it is
   * everything in the cell.
   */
  press(event: PointerEvent, paneId: string, byName: boolean): void {
    if (event.button !== 0 || this.held) return
    const { board, letters } = this.host.env()
    const cell = board.cellOf(paneId)
    if (!cell) return
    const many = cell.cell.panes.length > 1
    const from = this.at(event)
    if (byName && many) {
      const index = cell.cell.panes.findIndex((pane) => pane.id === paneId)
      if (index !== cell.cell.activeTabIndex) {
        this.host.onOpenTab(cell.cell.id, index)
      }
    }
    const name = placeNames(cell.cell, cell.w, letters).names.get(paneId)
    this.pressed(event, byName && many ? 4 : 6, (move) => {
      this.pick(cell, paneId, from, {
        tab: byName && many,
        grip:
          byName && many && name
            ? from.x - cell.x - name.x + NAME_HELD / 2
            : null,
      })
      this.to = this.at(move)
      this.listen(false)
    })
  }

  /** A press that waits for the pointer to move before it means anything. */
  private pressed(
    event: PointerEvent,
    reach: number,
    begin: (move: PointerEvent) => void,
    click?: (up: PointerEvent) => void,
  ): void {
    const { clientX, clientY } = event
    const quit = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', quit)
    }
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < reach) return
      quit()
      begin(e)
    }
    const up = (e: PointerEvent) => {
      quit()
      click?.(e)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', quit)
  }

  private pick(
    cell: PlacedCell,
    lead: string,
    at: { x: number; y: number },
    options: { tab: boolean; grip: number | null; keys?: boolean },
  ): void {
    const { tab, grip, keys = false } = options
    const panes = tab
      ? cell.cell.panes.filter((pane) => pane.id === lead)
      : cell.cell.panes
    const open = tab
      ? lead
      : (cell.cell.panes[cell.cell.activeTabIndex]?.id ?? lead)
    // The chart keeps its shape and shrinks as a picture: laying it out again
    // at the size of a card would only throw away what you are looking at.
    const shrinks = tab || (cell.w > 420 && panes[0]?.type !== 'chart')
    const box: Rect = shrinks
      ? {
          x: cell.x,
          y: cell.y,
          w: Math.min(cell.w, HAND.w),
          h: Math.min(cell.h, HAND.h),
        }
      : { x: cell.x, y: cell.y, w: cell.w, h: cell.h }
    this.begin(
      {
        hold: {
          paneIds: panes.map((pane) => pane.id),
          lead: open,
          grip,
          from: at.x,
        },
        panes: [...panes],
        ids: newIds(),
        fresh: false,
        tab,
        keys,
        sticky: false,
        target: tab
          ? {
              zone: 'tab',
              cellId: cell.cell.id,
              columnId: cell.column.id,
              index: cell.cell.panes.findIndex((pane) => pane.id === lead),
            }
          : null,
        left: false,
        out: false,
        turn: 0,
        box,
        home: cell,
      },
      at,
      tab ? clamp((grip ?? 40) - 6, 8, 90) : clamp(at.x - box.x, 0, box.w - 8),
      tab ? 10 : clamp(at.y - box.y, 0, box.h),
      shrinks && !tab ? 1.12 : 1,
    )
  }

  /**
   * A panel that is not on the board yet, out of the list. Held by the button
   * it follows the drag; clicked, it stays in the hand until you click a place.
   * Taken with the keyboard there is no `client`: it opens the foot of the last
   * column, and the arrows go on from there.
   */
  pickFresh(
    pane: PaneInstance,
    client: { x: number; y: number } | null,
    sticky: boolean,
  ): void {
    if (this.held) this.cancel()
    const { layout, size } = this.host.env()
    const at = client
      ? this.toBoard(client.x, client.y)
      : { x: size.w / 2, y: size.h / 3 }
    this.begin(
      {
        hold: { paneIds: [pane.id], lead: pane.id, grip: null, from: at.x },
        panes: [pane],
        ids: newIds(),
        fresh: true,
        tab: false,
        keys: !client,
        sticky,
        target: null,
        left: false,
        out: true,
        turn: 0,
        box: { x: at.x - FRESH.w / 2, y: at.y - 10, ...FRESH },
        home: null,
      },
      at,
      FRESH.w / 2,
      10,
      0.4,
    )
    this.listen(sticky)
    if (client) {
      this.aim(this.find())
      return
    }
    const places = everyPlace(layout, this.held!.hold)
    this.walkTo(
      places.filter(({ zone }) => zone === 'bottom').at(-1) ?? places[0],
    )
  }

  private begin(
    held: Held,
    at: { x: number; y: number },
    gripX: number,
    gripY: number,
    scale: number,
  ): void {
    const { box } = held
    this.grip = {
      x: gripX,
      y: gripY,
      x0: box.x + gripX,
      y0: box.y + gripY,
    }
    this.smallest = Math.min(1, HAND.w / box.w, (HAND.h + 10) / box.h)
    this.to = at
    this.next = held.target
    this.now = {
      x: at.x - box.x - gripX,
      y: at.y - box.y - gripY,
      r: 0,
      k: scale,
      vx: 0,
      vk: 0,
    }
    this.held = held
    this.host.onHeld(held)
    this.follow()
  }

  // ── In the hand ───────────────────────────────────────────────────

  private at(event: PointerEvent): { x: number; y: number } {
    return this.toBoard(event.clientX, event.clientY)
  }

  private toBoard(x: number, y: number): { x: number; y: number } {
    const box = this.host.surface()?.getBoundingClientRect()
    return { x: x - (box?.left ?? 0), y: y - (box?.top ?? 0) }
  }

  private panel(): HTMLElement | null {
    const { held } = this
    if (!held) return null
    return (
      this.host
        .surface()
        ?.querySelector<HTMLElement>(
          `[data-pane-id="${CSS.escape(held.hold.lead)}"]`,
        ) ?? null
    )
  }

  private name(): HTMLElement | null {
    return (
      this.host.surface()?.querySelector<HTMLElement>('[data-held-name]') ??
      null
    )
  }

  /** The held name's own spot on the row, following the pointer. */
  private nameAt(held: Held): { x: number; y: number } | null {
    const row = this.row(held)
    if (!row) return null
    const { letters } = this.host.env()
    const width = (letters.get(held.hold.lead) ?? 60) + NAME_PAD + NAME_HELD
    return {
      x: clamp(
        this.to.x - (held.hold.grip ?? width / 2),
        row.x - 5,
        row.x + row.w - width - 8,
      ),
      // It gives a little when you pull it off the row, before it lets go.
      y: row.y + clamp(this.to.y - row.y - 14, -16, 34) * 0.4,
    }
  }

  /** The row a name is over, on the board as it will be. */
  private row(held: Held): PlacedCell | undefined {
    if (held.target?.zone !== 'tab') return undefined
    const { layout, size, defs, natural } = this.host.env()
    return placeBoard(preview(layout, held), size, defs, natural).cellOf(
      held.hold.lead,
    )
  }

  private paint(): void {
    const { held, now, grip } = this
    if (!held) return
    if (held.target?.zone === 'tab') {
      const at = this.nameAt(held)
      const name = this.name()
      if (at && name) name.style.transform = `translate(${at.x}px, ${at.y}px)`
      return
    }
    const panel = this.panel()
    if (!panel) return
    panel.style.transformOrigin = `${grip.x}px ${grip.y}px`
    panel.style.transform = `translate(${now.x}px, ${now.y}px) rotate(${now.r}deg) scale(${now.k})`
  }

  private follow(): void {
    cancelAnimationFrame(this.frame)
    let last = performance.now()
    const step = (time: number) => {
      const { held, now, to, grip } = this
      if (!held) return
      const calm = prefersReducedMotion()
      const dt = clamp((time - last) / 1000, 0, 0.04)
      last = time
      if (held.target?.zone !== 'tab') {
        const ease = calm ? 1 : 1 - Math.exp(-dt * 26)
        const { home } = held
        // Over its old place it leans in, like a magnet.
        const near =
          !held.target &&
          held.left &&
          !held.keys &&
          !calm &&
          home !== null &&
          to.x > home.x &&
          to.x < home.x + home.w &&
          to.y > home.y &&
          to.y < home.y + home.h
        const pull = near ? 0.8 : 1
        const before = now.x
        now.x += ((to.x - grip.x0) * pull - now.x) * ease
        now.y += ((to.y - grip.y0) * pull - now.y) * ease
        now.vx += ((now.x - before) / Math.max(dt, 0.008) - now.vx) * 0.2
        const tilt = calm || near ? 0 : clamp(now.vx * 0.006, -9, 9) + 1.5
        now.r += (tilt - now.r) * (calm ? 1 : 0.16)
        if (calm) {
          now.k = this.smallest
        } else {
          now.vk += ((this.smallest - now.k) * 560 - now.vk * 27) * dt
          now.k += now.vk * dt
        }
      }
      this.paint()
      this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }

  private find(): DropTarget | null {
    const { held } = this
    if (!held) return null
    return findPlace(this.to.x, this.to.y, {
      ...this.host.env(),
      hold: held.hold,
      current: held.target,
    })
  }

  private aim(target: DropTarget | null): void {
    const { held, now, grip } = this
    if (!held || sameTarget(target, held.target)) return
    const wasRow = held.target?.zone === 'tab'
    const isRow = target?.zone === 'tab'
    if (wasRow && !isRow) {
      // Out of the row: the panel springs out of the name.
      Object.assign(now, {
        x: this.to.x - grip.x0,
        y: this.to.y - grip.y0,
        k: 0.2,
        vk: 0,
        r: 0,
        vx: 0,
      })
    }
    if (isRow && !wasRow) {
      const panel = this.panel()
      if (panel) panel.style.transform = ''
    }
    this.held = {
      ...held,
      target,
      turn: held.turn + 1,
      left: held.left || target !== null,
      out:
        held.out || !isRow || !wasRow || target.cellId !== held.target?.cellId,
    }
    this.host.onHeld(this.held)
    this.paint()
  }

  private listen(sticky: boolean): void {
    let rest: PointerEvent | null = null
    const move = (e: PointerEvent) => {
      if (!this.held) return
      if (this.held.keys) {
        // The arrows have it. A knock on the desk does not take it back.
        rest ??= e
        if (Math.hypot(e.clientX - rest.clientX, e.clientY - rest.clientY) < 12)
          return
        rest = null
        this.held = { ...this.held, keys: false }
      }
      this.to = this.at(e)
      const target = this.find()
      // In a row the name answers at once. A place waits a moment, so crossing
      // one on the way to another does not open it.
      if (target?.zone === 'tab' || this.held.target?.zone === 'tab') {
        clearTimeout(this.wait)
        this.next = target
        this.aim(target)
        return
      }
      if (sameTarget(target, this.next)) return
      this.next = target
      clearTimeout(this.wait)
      this.wait = setTimeout(() => this.aim(this.next), 45)
    }
    const end = (e: PointerEvent) => {
      if (sticky && e.type === 'pointerup') return
      this.quiet?.()
      if (!this.held) return
      if (sticky) {
        e.preventDefault()
        e.stopPropagation()
      }
      this.to = this.at(e)
      this.aim(e.type === 'pointercancel' ? null : this.find())
      this.drop()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    // The click that chose it from the list is not the one that places it.
    const later = sticky
      ? setTimeout(() => window.addEventListener('pointerdown', end, true), 0)
      : undefined
    this.quiet = () => {
      clearTimeout(this.wait)
      clearTimeout(later)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('pointerdown', end, true)
      this.quiet = null
    }
  }

  // ── Letting go ────────────────────────────────────────────────────

  drop(): void {
    const { held, now, grip } = this
    if (!held) return
    cancelAnimationFrame(this.frame)
    this.quiet?.()
    this.next = null
    const { target } = held
    const inRow = target?.zone === 'tab'
    const at = inRow ? this.nameAt(held) : null
    const panel = this.panel()
    if (panel) {
      panel.style.transform = ''
      panel.style.transformOrigin = ''
    }
    const landing: Landing | null = prefersReducedMotion()
      ? null
      : at
        ? {
            paneId: held.hold.lead,
            target,
            from: { cx: at.x, cy: at.y, w: 0, h: 0, r: 0, vx: 0 },
            thud: false,
          }
        : {
            paneId: held.hold.lead,
            target,
            from: {
              cx: grip.x0 + now.x + (held.box.w / 2 - grip.x) * now.k,
              cy: grip.y0 + now.y + (held.box.h / 2 - grip.y) * now.k,
              w: held.box.w * now.k,
              h: held.box.h * now.k,
              r: now.r,
              vx: now.vx,
            },
            thud: target !== null || held.left,
          }
    this.held = null
    if (target) this.host.onPlace(held, target, landing)
    else this.host.onReturn(held, landing)
    this.host.onHeld(null)
  }

  /** Back to where it was. */
  cancel(): void {
    const { held } = this
    if (!held) return
    clearTimeout(this.wait)
    const { home } = held
    this.aim(
      home && held.tab && !held.out
        ? {
            zone: 'tab',
            cellId: home.cell.id,
            columnId: home.column.id,
            index: home.cell.panes.findIndex(
              (pane) => pane.id === held.hold.lead,
            ),
          }
        : null,
    )
    this.drop()
  }

  dispose(): void {
    cancelAnimationFrame(this.frame)
    this.quiet?.()
    this.held = null
  }

  // ── With the keyboard ─────────────────────────────────────────────

  /** Space on a grip or a name. */
  pickWithKeys(paneId: string, byName: boolean): void {
    if (this.held) return
    const { board, letters } = this.host.env()
    const cell = board.cellOf(paneId)
    if (!cell) return
    const tab = byName && cell.cell.panes.length > 1
    const name = placeNames(cell.cell, cell.w, letters).names.get(paneId)
    const at =
      tab && name
        ? { x: cell.x + name.x + name.w / 2, y: cell.y + 14 }
        : { x: cell.x + cell.w / 2, y: cell.y + 30 }
    this.pick(cell, paneId, at, { tab, grip: null, keys: true })
  }

  /** True when the key was for the panel in the hand. */
  key(event: KeyboardEvent): boolean {
    const { held } = this
    if (!held) return false
    if (event.key === 'Escape') {
      this.cancel()
      return true
    }
    if (event.key === ' ' || event.key === 'Enter') {
      if (held.keys || held.target) this.drop()
      return true
    }
    const direction = (
      {
        ArrowLeft: { x: -1, y: 0 },
        ArrowRight: { x: 1, y: 0 },
        ArrowUp: { x: 0, y: -1 },
        ArrowDown: { x: 0, y: 1 },
      } as Record<string, { x: number; y: number } | undefined>
    )[event.key]
    if (!direction) return false

    const here = held.target
      ? this.boxOf(held, held.target)
      : (held.home ?? held.box)
    const places = everyPlace(this.host.env().layout, held.hold).flatMap(
      (target) => {
        const box = this.boxOf(held, target)
        return box ? [{ target, box }] : []
      },
    )
    const target = here ? nextPlace(here, places, direction) : null
    if (target) this.walkTo(target)
    return true
  }

  private walkTo(target: DropTarget): void {
    const { held } = this
    const box = held && this.boxOf(held, target)
    if (!box) return
    this.held = { ...held, keys: true }
    // Low enough to leave the words of the place in view, never off the board.
    const foot = this.host.env().size.h - held.box.h * this.smallest
    this.to = {
      x: box.x + box.w / 2,
      y: Math.min(box.y + box.h / 2 + (target.zone === 'tab' ? 0 : 20), foot),
    }
    this.next = target
    this.aim(target)
  }

  /** Where a place would be on the board once it is open. */
  private boxOf(held: Held, target: DropTarget): Rect | null {
    const { layout, size, defs, natural, letters } = this.host.env()
    const { lead } = held.hold
    const board = placeBoard(
      putPanes(layout, held.panes, target, lead, held.ids),
      size,
      defs,
      natural,
    )
    const cell = board.cellOf(lead)
    if (!cell || target.zone !== 'tab') return cell ?? null
    const name = placeNames(cell.cell, cell.w, letters, lead).names.get(lead)
    return name ? { x: cell.x + name.x, y: cell.y, w: name.w, h: 28 } : cell
  }
}
