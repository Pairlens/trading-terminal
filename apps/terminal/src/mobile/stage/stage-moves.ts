// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The moves between the five tabs.
 *
 * The chart stays where it is, and everything else comes out of it or out of
 * the bar, and goes back to where it came from:
 *
 *  - The price is one thing on Chart, Trade and the watchlist, so it walks.
 *  - The chart folds into the little line of its own row, and unfolds from it.
 *  - Watchlist and Trade share one sheet. It rises out of the bar, sinks back
 *    into it, and between the two it stays and only its content walks.
 *  - The assistant is its bubble, grown until you are inside it.
 *  - Discover's tiles are dealt out of the compass, except the class you are
 *    trading, which comes from the market chip.
 *
 * React has already put the new tab in place when this runs, so every move
 * starts from a measurement taken in the same commit (`measure`) and ends
 * where the element already is. Nothing here holds state, and a press always
 * counts: whatever is moving is taken over from where it is.
 *
 * Someone who asked for less movement gets the new tab, and nothing moves.
 */
import type { MobileTab } from '../mobile-focus-context'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

type Box = { x: number; y: number; w: number; h: number }
type Copied = { node: HTMLElement; box: Box; text: Box }

export type StageMeasure = {
  price: Copied | null
  change: Copied | null
  priceBox: Box | null
  time: Box | null
  pair: Box | null
  /** How far the sheet's top edge is from the top of the phone. */
  sheetTop: number | null
  clip: string | null
  tile: { box: Box; color: string } | null
  row: { price: Box | null; change: Box | null } | null
}

const SOFT = 'cubic-bezier(.2,.9,.25,1)'
const SPRING = 'cubic-bezier(.3,1.4,.45,1)'
const WALK_IN = 'cubic-bezier(.45,0,.15,1)'
const WALK_OUT = 'cubic-bezier(.85,0,.55,1)'
const FULL = 'inset(0px 0px 0px 0px round 0px)'

const ORDER: Array<MobileTab> = [
  'watchlist',
  'trade',
  'chart',
  'copilot',
  'discover',
]
const onSheet = (tab: MobileTab) => tab === 'watchlist' || tab === 'trade'

const part = (root: Element, name: string) =>
  root.querySelector<HTMLElement>(`[data-move="${name}"]`)
const paneOf = (root: Element, tab: MobileTab) =>
  root.querySelector<HTMLElement>(`[data-stage-pane="${tab}"]`)

/** The row of the market on the chart, if the list shows it right now. */
function rowOf(root: Element): HTMLElement | null {
  const row =
    paneOf(root, 'watchlist')?.querySelector<HTMLElement>('[data-row-on]') ??
    null
  if (!row) return null
  const box = row.getBoundingClientRect()
  return box.height > 0 && box.top > 60 && box.bottom < window.innerHeight
    ? row
    : null
}
const inRow = (row: Element | null, name: string) =>
  row?.querySelector<HTMLElement>(`[data-row="${name}"]`) ?? null

/** Everything a stage has on its way, so the next press can take it over. */
export class StageMoves {
  private running: Array<Animation> = []
  private flying: Array<HTMLElement> = []
  /** The row that was pressed, when a press on a row is why the tab changed. */
  private pressed: { row: HTMLElement; at: number } | null = null

  constructor(private readonly root: HTMLElement) {}

  /** Remember which row a finger is on: its coin flies into the chip. */
  notePress(target: EventTarget | null): void {
    const row =
      target instanceof Element
        ? target.closest<HTMLElement>('[data-row-open]')
        : null
    this.pressed = row ? { row, at: performance.now() } : null
  }

  private box(element: Element): Box {
    const a = element.getBoundingClientRect()
    const b = this.root.getBoundingClientRect()
    return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }
  }

  /** The text itself, without the room around it. */
  private textBox(element: Element): Box {
    const range = document.createRange()
    range.selectNodeContents(element)
    const a = range.getBoundingClientRect()
    const b = this.root.getBoundingClientRect()
    return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }
  }

  private copy(element: HTMLElement | null): Copied | null {
    if (!element) return null
    const style = getComputedStyle(element)
    const node = element.cloneNode(true) as HTMLElement
    for (const key of [
      'display',
      'alignItems',
      'height',
      'fontFamily',
      'fontSize',
      'fontWeight',
      'fontVariantNumeric',
      'letterSpacing',
      'lineHeight',
      'color',
    ] as const) {
      node.style[key] = style[key]
    }
    node.style.margin = '0'
    const box = this.box(element)
    return { node, box, text: this.textBox(element) }
  }

  measure(): StageMeasure {
    const { root } = this
    const sheet = part(root, 'desk')
    const copilot = part(root, 'copilot')
    const tile = root.querySelector<HTMLElement>('[data-move-tile="on"]')
    const row = rowOf(root)
    const price = part(root, 'price')
    // A price still on its way is measured where it is, not where it is going.
    const live = this.flying.filter((node) => node.dataset.live)
    const copied = this.copy(price)
    const change = this.copy(part(root, 'change'))
    if (copied && live[0]) copied.box = copied.text = this.box(live[0])
    if (change && live[1]) change.box = change.text = this.box(live[1])
    const time = part(root, 'time')
    const boxed = (element: Element | null) =>
      element ? this.box(element) : null
    return {
      price: copied,
      change,
      priceBox: boxed(price),
      time: boxed(time),
      pair: boxed(part(root, 'pair')),
      sheetTop:
        sheet && sheet.dataset.off === undefined ? this.box(sheet).y : null,
      clip:
        copilot && copilot.dataset.off === undefined
          ? getComputedStyle(copilot).clipPath
          : null,
      tile: tile
        ? {
            box: this.box(tile),
            color: getComputedStyle(tile).backgroundColor,
          }
        : null,
      row: row
        ? {
            price: this.cell(row, 'price'),
            change: this.cell(row, 'change'),
          }
        : null,
    }
  }

  private cell(row: Element | null, name: string): Box | null {
    const cell = inRow(row, name)
    return cell ? this.textBox(cell) : null
  }

  private move(
    element: Element | null | undefined,
    frames: Array<Keyframe>,
    duration: number,
    options: KeyframeAnimationOptions = {},
  ): Animation | null {
    if (!element) return null
    const animation = element.animate(frames, {
      easing: SOFT,
      fill: 'backwards',
      ...options,
      duration,
    })
    this.running.push(animation)
    return animation
  }

  /** Invisible until `at`, then there. */
  private until(element: Element | null, duration: number, at: number): void {
    this.move(
      element,
      [{ opacity: 0 }, { opacity: 0, offset: at }, { opacity: 1 }],
      duration,
      { easing: 'linear' },
    )
  }

  private hide(element: Element | null, duration: number): void {
    this.move(element, [{ opacity: 0 }, { opacity: 0 }], duration)
  }

  private fly(
    box: Box,
    child: HTMLElement | null,
    frames: Array<Keyframe>,
    duration: number,
    options: KeyframeAnimationOptions = {},
  ): HTMLElement {
    const node = document.createElement('div')
    node.className = 'pl-flying'
    node.setAttribute('aria-hidden', 'true')
    Object.assign(node.style, {
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.w}px`,
      height: `${box.h}px`,
    })
    if (child) node.append(child)
    this.root.append(node)
    this.flying.push(node)
    const animation = this.move(node, frames, duration, {
      fill: 'both',
      ...options,
    })
    if (animation) {
      animation.onfinish = () => {
        node.remove()
        this.flying = this.flying.filter((other) => other !== node)
      }
    }
    return node
  }

  /** Stop everything where it is. */
  stop(): void {
    for (const animation of this.running) animation.cancel()
    for (const node of this.flying) node.remove()
    this.running = []
    this.flying = []
    part(this.root, 'plot')?.removeAttribute('data-lifted')
  }

  /**
   * The new tab is in the DOM, and the old one still is. Returns how long the
   * old one has to stay there.
   */
  play(was: MobileTab, now: MobileTab, before: StageMeasure): number {
    const { root } = this
    this.stop()
    const desk = part(root, 'desk')
    if (desk) desk.style.transform = ''
    const number = part(root, 'price')
    if (number) number.style.transform = ''
    if (prefersReducedMotion()) return 0

    const forward = ORDER.indexOf(now) > ORDER.indexOf(was) ? 1 : -1
    const over = was === 'copilot' || was === 'discover'
    const row = rowOf(root)
    const pressed =
      this.pressed && performance.now() - this.pressed.at < 900
        ? this.pressed.row
        : null
    this.pressed = null

    let folds = false
    if (now === 'watchlist' && row && !over) {
      this.carry(row, before, false, was === 'trade')
      if (was === 'chart') folds = this.fold(row, false)
    } else if (was === 'watchlist' && (now === 'chart' || now === 'trade')) {
      const from = pressed ?? row
      if (from && before.row) this.carry(from, before, true, now === 'trade')
      if (from && now === 'chart') folds = this.fold(from, true)
    }

    // One number, two sizes.
    if (!over && was !== 'watchlist') this.resize(before, now)

    if (onSheet(now)) {
      this.sheetIn(was, now, before, forward, over, folds)
    } else if (onSheet(was)) {
      this.sheetOut(now, before)
    }

    if (now === 'copilot') this.assistantIn()
    if (was === 'copilot') this.assistantOut(before.clip)
    if (now === 'discover') this.discoverIn(was, before)
    if (was === 'discover') this.discoverOut(now, before)
    if (pressed?.isConnected) this.coin(pressed)

    return 460
  }

  /**
   * The same tab, and yet the price got smaller or the sheet gave way: a tool
   * opened over the chart, or an order got a price of its own.
   */
  repose(now: MobileTab, before: StageMeasure): void {
    if (prefersReducedMotion()) return
    this.resize(before, now)
    const desk = part(this.root, 'desk')
    if (!desk || before.sheetTop === null || desk.dataset.off !== undefined) {
      return
    }
    const top = this.box(desk).y
    if (Math.abs(top - before.sheetTop) < 1) return
    // Its top edge and not the whole sheet: it stands on the bar below.
    this.move(
      desk,
      [{ top: `${before.sheetTop}px` }, { top: `${top}px` }],
      360,
      { easing: 'cubic-bezier(.3,1.05,.4,1)' },
    )
  }

  /* ── the price ─────────────────────────────────────────────────── */

  private resize(before: StageMeasure, now: MobileTab): void {
    if (now === 'watchlist') return
    const number = part(this.root, 'price')
    if (!number || !before.priceBox) return
    const after = this.box(number)
    if (Math.abs(after.h - before.priceBox.h) < 2) return
    this.move(
      number,
      [{ transform: to(after, before.priceBox) }, { transform: 'none' }],
      440,
      { easing: 'cubic-bezier(.3,1.12,.4,1)' },
    )
    this.move(
      part(this.root, 'change'),
      [
        {
          transform:
            after.h < before.priceBox.h
              ? 'translateX(-16px)'
              : 'translateY(-14px)',
          opacity: 0,
        },
        { transform: 'none', opacity: 1 },
      ],
      240,
      { delay: 190 },
    )
    const time = part(this.root, 'time')
    if (time && before.time) {
      const box = this.box(time)
      const dx = before.time.x + before.time.w / 2 - box.x - box.w / 2
      const dy = before.time.y + before.time.h / 2 - box.y - box.h / 2
      this.move(
        time,
        [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }],
        440,
        { easing: 'cubic-bezier(.3,1.2,.4,1)' },
      )
    }
  }

  /** The price and its move walk between the top of the chart and their row. */
  private carry(
    row: HTMLElement,
    before: StageMeasure,
    opening: boolean,
    beside: boolean,
  ): void {
    const { root } = this
    const time = 440
    const easing = opening ? WALK_OUT : WALK_IN
    const direction = opening ? 'reverse' : 'normal'
    const ends = ['price', 'change'] as const
    ends.forEach((name, i) => {
      const element = part(root, name)
      const from = opening ? this.copy(element) : before[name]
      const cell = inRow(row, name)
      // Opening, the list is already on its way out: where the cell was.
      const target = opening
        ? (before.row?.[name] ?? this.cell(row, name))
        : this.cell(row, name)
      if (!from || !target || target.w === 0) return
      if (i === 1 && beside) {
        if (opening) this.until(element, time, 0.7)
        return
      }
      const scale = target.w / (from.text.w || 1)
      const end: Box = {
        x: target.x,
        y: target.y + target.h / 2 - (from.box.h * scale) / 2,
        w: from.box.w * scale,
        h: from.box.h * scale,
      }
      const path: Array<Keyframe> = [{ transform: 'none' }]
      if (beside) {
        // Past the sheet's edge first, then down into the row.
        path.push({
          transform: `translate(${(end.x - from.box.x) * 0.82}px,${
            (end.y - from.box.y) * 0.16
          }px) scale(${1 + (scale - 1) * 0.6})`,
          offset: 0.52,
        })
      }
      path.push({ transform: to(from.box, end) })
      const node = this.fly(from.box, from.node, path, time, {
        easing,
        direction,
      })
      node.dataset.live = name
      this.move(
        node,
        [{ opacity: 1 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }],
        time,
        { easing: 'linear', direction, fill: 'both' },
      )
      if (opening) {
        this.until(element, time, 0.97)
        this.move(
          cell,
          [{ opacity: 1 }, { opacity: 0, offset: 0.14 }, { opacity: 0 }],
          time,
          { easing: 'linear' },
        )
      } else {
        this.hide(element, time)
        this.until(cell, time, 0.74)
      }
    })
    const day = part(root, 'day')
    if (!beside && day) {
      if (opening) this.until(day, time, 0.75)
      else this.hide(day, time)
    }
  }

  /* ── the chart ─────────────────────────────────────────────────── */

  /** The chart folds into the little line of its own row, or out of it. */
  private fold(row: HTMLElement, opening: boolean): boolean {
    const plot = part(this.root, 'plot')
    const line = inRow(row, 'line')
    if (!plot || !line) return false
    const a = this.box(plot)
    const b = this.box(line)
    if (b.w === 0) return false
    const time = 440
    plot.dataset.lifted = ''
    const animation = this.move(
      plot,
      [
        { transform: 'none', opacity: 1 },
        { opacity: 1, offset: 0.86 },
        { transform: to(a, b), opacity: 0 },
      ],
      time,
      {
        easing: opening ? WALK_OUT : WALK_IN,
        direction: opening ? 'reverse' : 'normal',
      },
    )
    if (animation) {
      animation.onfinish = () => plot.removeAttribute('data-lifted')
    }
    if (opening) this.hide(line, time)
    else this.until(line, time, 0.72)
    return true
  }

  /** The coin of the row you pressed becomes the one in the chip. */
  private coin(row: HTMLElement): void {
    const from = inRow(row, 'coin')
    const chip = part(this.root, 'coin')
    if (!from || !chip) return
    const a = this.box(from)
    const b = this.box(chip)
    if (a.w === 0) return
    const node = from.cloneNode(true) as HTMLElement
    this.fly(
      a,
      node,
      [
        { transform: 'none' },
        {
          transform: `translate(${(b.x - a.x) * 0.5 - 14}px,${
            (b.y - a.y) * 0.62
          }px) scale(.95)`,
          offset: 0.5,
        },
        { transform: to(a, b) },
      ],
      420,
      { easing: 'cubic-bezier(.4,0,.2,1)' },
    )
    this.until(chip, 420, 0.97)
    this.move(
      part(this.root, 'pair'),
      [
        { transform: 'none' },
        { transform: 'scale(1.06,.92)', offset: 0.3 },
        { transform: 'scale(.98,1.04)', offset: 0.65 },
        { transform: 'none' },
      ],
      300,
      { delay: 400, easing: 'ease-out', fill: 'none' },
    )
  }

  /* ── the sheet ─────────────────────────────────────────────────── */

  private rise(element: Element | null, delay = 0, by = 34): void {
    if (!element) return
    ;[...element.querySelectorAll('[data-rise]')]
      .slice(0, 12)
      .forEach((item, i) => {
        this.move(
          item,
          [
            { transform: `translateY(${by}px)`, opacity: 0 },
            { transform: 'none', opacity: 1 },
          ],
          340,
          { delay: delay + i * 24, easing: 'cubic-bezier(.2,1.15,.35,1)' },
        )
      })
  }

  private sheetIn(
    was: MobileTab,
    now: MobileTab,
    before: StageMeasure,
    forward: number,
    over: boolean,
    folds: boolean,
  ): void {
    const { root } = this
    const desk = part(root, 'desk')
    if (!desk) return
    const box = this.box(desk)
    const pane = paneOf(root, now)
    if (onSheet(was)) {
      const top = before.sheetTop ?? box.y
      this.move(
        desk,
        [{ transform: `translateY(${top - box.y}px)` }, { transform: 'none' }],
        400,
      )
      const gone = paneOf(root, was)
      const easing = 'cubic-bezier(.3,.85,.3,1)'
      this.move(
        gone,
        [
          { transform: 'none' },
          { transform: `translateX(${-forward * box.w}px)` },
        ],
        420,
        { easing, fill: 'both' },
      )
      this.move(
        pane,
        [
          { transform: `translateX(${forward * box.w}px)` },
          { transform: 'none' },
        ],
        420,
        { easing },
      )
      ;[...(pane?.querySelectorAll('[data-rise]') ?? [])]
        .slice(0, 12)
        .forEach((item, i) => {
          this.move(
            item,
            [
              { transform: `translateX(${forward * (24 + i * 16)}px)` },
              { transform: 'none' },
            ],
            460,
            { easing: 'cubic-bezier(.2,1.1,.35,1)' },
          )
        })
      return
    }
    this.move(
      desk,
      [
        {
          transform: `translateY(${over ? 90 : root.offsetHeight - box.y - 74}px)`,
        },
        { transform: 'translateY(-7px)', offset: 0.72 },
        { transform: 'none' },
      ],
      over ? 380 : 440,
      { easing: 'cubic-bezier(.25,.8,.35,1)', delay: over ? 60 : 0 },
    )
    this.rise(pane, folds ? 60 : over ? 130 : 110, folds ? 24 : 34)
  }

  private sheetOut(now: MobileTab, before: StageMeasure): void {
    const { root } = this
    const desk = part(root, 'desk')
    if (!desk || now !== 'chart') return
    const box = this.box(desk)
    const from = (before.sheetTop ?? box.y) - box.y
    this.move(
      desk,
      [
        { transform: `translateY(${from}px)` },
        { transform: `translateY(${root.offsetHeight - box.y - 68}px)` },
      ],
      340,
      { easing: 'cubic-bezier(.45,.05,.55,1)', fill: 'both' },
    )
  }

  /* ── the assistant ─────────────────────────────────────────────── */

  /** The bubble in the bar, as a clip of the whole screen. */
  private seed(): string {
    const icon = this.root.querySelector('[data-tab-icon="copilot"]')
    if (!icon) return FULL
    const b = this.box(icon)
    const { offsetWidth: w, offsetHeight: h } = this.root
    return `inset(${b.y}px ${w - b.x - b.w}px ${h - b.y - b.h}px ${b.x}px round 11px 11px 11px 4px)`
  }

  private halfway(share: number): string {
    const { offsetWidth: w, offsetHeight: h } = this.root
    const side = Math.round(w * 0.1)
    return `inset(${Math.round(h * share)}px ${side}px 0px ${side}px round 150px 150px 150px 50px)`
  }

  private assistantIn(): void {
    const layer = part(this.root, 'copilot')
    if (!layer) return
    this.move(
      layer,
      [
        { clipPath: this.seed() },
        { clipPath: this.halfway(0.41), offset: 0.42 },
        { clipPath: FULL },
      ],
      500,
      { easing: 'cubic-bezier(.4,.1,.25,1)' },
    )
    // A conversation has its own ground: it comes up inside the bubble.
    const talk = layer.querySelector(
      ".pl-copilot-mobile:not([data-mode='blank'])",
    )
    this.move(talk, [{ opacity: 0 }, { opacity: 1 }], 260, { delay: 190 })
    layer
      .querySelectorAll('[data-move="ask-title"] [data-word]')
      .forEach((word, i) => {
        this.move(
          word,
          [
            {
              transform: `translateY(70px) rotate(${i % 2 ? 5 : -5}deg)`,
              opacity: 0,
            },
            { opacity: 1, offset: 0.4 },
            { transform: 'none', opacity: 1 },
          ],
          440,
          { delay: 190 + i * 45, easing: 'cubic-bezier(.2,1.25,.35,1)' },
        )
      })
    this.rise(layer, 300, 40)
    this.move(
      part(layer, 'ask-field'),
      [
        { transform: 'translateY(90px) scaleX(.3)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      420,
      { delay: 240, easing: 'cubic-bezier(.25,1.2,.4,1)' },
    )
  }

  private assistantOut(clip: string | null): void {
    const layer = part(this.root, 'copilot')
    if (!layer) return
    this.move(layer.firstElementChild, [{ opacity: 1 }, { opacity: 0 }], 120, {
      fill: 'both',
    })
    this.move(
      layer,
      [
        { clipPath: clip && clip !== 'none' ? clip : FULL },
        { clipPath: this.halfway(0.48), offset: 0.5 },
        { clipPath: this.seed() },
      ],
      380,
      { easing: 'cubic-bezier(.45,0,.5,1)', fill: 'both' },
    )
    this.move(
      this.root.querySelector('[data-tab-icon="copilot"]'),
      [
        { transform: 'none' },
        { transform: 'scale(1.5,1.3)', offset: 0.3 },
        { transform: 'scale(.86,1.1)', offset: 0.65 },
        { transform: 'none' },
      ],
      320,
      { delay: 330, easing: 'ease-out', fill: 'none' },
    )
  }

  /* ── Discover ──────────────────────────────────────────────────── */

  private discoverIn(was: MobileTab, before: StageMeasure): void {
    const { root } = this
    const layer = part(root, 'discover')
    if (!layer) return
    this.move(
      part(layer, 'ground'),
      [
        { transform: `translateY(${root.offsetHeight - 74}px)` },
        { transform: 'none' },
      ],
      360,
      { easing: 'cubic-bezier(.3,.9,.3,1)' },
    )
    const compass = root.querySelector('[data-tab-icon="discover"]')
    const c = compass ? this.box(compass) : null
    const tiles = [...layer.querySelectorAll<HTMLElement>('[data-move-tile]')]
    tiles.forEach((tile, i) => {
      const box = this.box(tile)
      if (tile.dataset.moveTile === 'on' && was !== 'copilot' && before.pair) {
        this.move(
          tile,
          [
            {
              transform: to(box, before.pair),
              transformOrigin: '0 0',
              borderRadius: '30px',
            },
            { transform: 'none', transformOrigin: '0 0' },
          ],
          460,
          { easing: 'cubic-bezier(.35,1.1,.35,1)' },
        )
        for (const child of tile.children) this.until(child, 460, 0.55)
        return
      }
      if (!c) return
      this.move(
        tile,
        [
          {
            transform: `translate(${c.x + c.w / 2 - box.x - box.w / 2}px,${
              c.y + c.h - box.y - box.h / 2
            }px) scale(.14) rotate(${i % 2 ? 24 : -24}deg)`,
          },
          { transform: 'none' },
        ],
        500,
        {
          delay: 70 + (tiles.length - 1 - i) * 38,
          easing: 'cubic-bezier(.25,1.18,.35,1)',
        },
      )
    })
    this.move(
      part(layer, 'title'),
      [
        { transform: 'translateY(60px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      380,
      { delay: 160, easing: 'cubic-bezier(.2,1.2,.35,1)' },
    )
    this.rise(layer, 210, 46)
  }

  private discoverOut(now: MobileTab, before: StageMeasure): void {
    const { root } = this
    const layer = part(root, 'discover')
    if (!layer) return
    this.move(
      layer,
      [
        { transform: 'none' },
        {
          transform: `translateY(${now === 'copilot' ? 0 : root.offsetHeight - 68}px)`,
        },
      ],
      380,
      { easing: 'cubic-bezier(.5,0,.5,1)', fill: 'both' },
    )
    const pair = part(root, 'pair')
    if (now === 'copilot' || !before.tile || !pair) return
    if (before.tile.box.y < -80) return
    const end = this.box(pair)
    const node = this.fly(
      before.tile.box,
      null,
      [
        { transform: 'none', opacity: 1 },
        { transform: to(before.tile.box, end), opacity: 1, offset: 0.8 },
        { transform: to(before.tile.box, end), opacity: 0 },
      ],
      420,
      { easing: 'cubic-bezier(.45,0,.3,1)' },
    )
    node.style.background = before.tile.color
    node.style.borderRadius = '16px'
    this.hide(root.querySelector('[data-move-tile="on"]'), 420)
  }

  /** The sheet follows a finger, and the price grows back with it. */
  pull(by: number, grows: boolean): void {
    const desk = part(this.root, 'desk')
    if (desk) desk.style.transform = `translateY(${by}px)`
    const number = grows ? part(this.root, 'price') : null
    if (number) {
      const share = Math.min(1, Math.max(0, by / 420))
      number.style.transform = `scale(${1 + share * 1.2})`
    }
  }

  /** Let go of a sheet that was not pulled far enough. */
  settle(from: number): void {
    const desk = part(this.root, 'desk')
    if (!desk) return
    desk.style.transform = ''
    const number = part(this.root, 'price')
    const grown = number?.style.transform
    if (number) number.style.transform = ''
    if (prefersReducedMotion()) return
    this.move(
      desk,
      [{ transform: `translateY(${from}px)` }, { transform: 'none' }],
      320,
      { easing: SPRING },
    )
    if (number && grown) {
      this.move(number, [{ transform: grown }, { transform: 'none' }], 320)
    }
  }
}

function to(a: Box, b: Box): string {
  return `translate(${b.x - a.x}px,${b.y - a.y}px) scale(${b.w / (a.w || 1)},${
    b.h / (a.h || 1)
  })`
}
