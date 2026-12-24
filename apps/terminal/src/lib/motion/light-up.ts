// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How the assistant shows where something is: a drop leaves the word in its
 * answer, lands on the panel, and the panel's own ground turns the
 * assistant's colour from behind.
 *
 * Nothing is ever drawn over the panel. The plate sits under the content of
 * the surface that holds it, with a window cut to the panel's data, so a
 * price keeps its contrast and a button keeps taking clicks while it is lit.
 *
 * Plain DOM and the browser's own animations on purpose: this runs beside a
 * chart pushing frames, and no React state changes while it is on screen.
 */
import { boxIn } from './question-flight'
import { prefersReducedMotion } from './reduced-motion'

export type Point = { x: number; y: number }

export type LitTarget = {
  /**
   * The surface the plate goes under: a board column, a page's card, the
   * terminal's frame. It must be positioned and isolated.
   */
  host: HTMLElement
  /** The panel itself. Absent when the whole page is meant. */
  panel?: HTMLElement
  /** The panel's own title row, which is what shows the colour. */
  head?: HTMLElement | null
  /** The card the panel is on, where the host holds more than one. */
  card?: HTMLElement | null
  /** The panel's content, where it is not inside `panel`. */
  body?: HTMLElement | null
}

/** From a panel to the middle of the line above or below it. */
const SEAM = 12
/** Colour left showing on the sides and under a lit panel. */
const EDGE = 7

const WAVE = 'cubic-bezier(.3,.55,.35,1)'

/**
 * Light a target. `at` is the point on screen the wave starts from. Returns
 * what puts it out; it is safe to call that more than once.
 */
export function lightUp(
  target: LitTarget,
  options: { at?: Point | null; lifeMs: number },
): () => void {
  const { host, panel, head, card } = target
  const calm = prefersReducedMotion()

  const plate = document.createElement('div')
  plate.className = panel ? 'lit-plate' : 'lit-plate lit-page'
  plate.setAttribute('aria-hidden', 'true')
  const well = panel ? document.createElement('div') : null
  if (well) {
    well.className = 'lit-window'
    plate.append(well)
  }
  host.append(plate)

  const seams: Array<HTMLElement> = []
  const place = () => {
    if (!panel || !well) return
    const box = boxIn(host, panel)
    const ground = card
      ? boxIn(host, card)
      : { left: 0, top: 0, width: host.clientWidth, height: host.clientHeight }
    const end = ground.top + ground.height
    const over = box.top - SEAM
    const top = over < ground.top + 4 ? ground.top : over
    const under = box.top + box.height + SEAM
    const bottom = under > end - 4 ? end : under
    Object.assign(plate.style, {
      top: `${top}px`,
      left: `${ground.left}px`,
      width: `${ground.width}px`,
      height: `${bottom - top}px`,
    })
    const row = head ? boxIn(host, head) : null
    const band = row ? Math.round(row.top + row.height - top + 3) : EDGE
    well.style.inset = `${band}px ${EDGE}px ${EDGE}px`

    // The lines above and below would cut the plate's edges in two.
    for (const seam of host.querySelectorAll<HTMLElement>('[data-pane-seam]')) {
      const line = boxIn(host, seam)
      const middle = line.top + line.height / 2
      const across = line.left + line.width / 2 - ground.left
      const touches =
        across > 0 &&
        across < ground.width &&
        (Math.abs(middle - top) < 3 || Math.abs(middle - bottom) < 3)
      if (touches && !seams.includes(seam)) {
        seam.dataset.lit = ''
        seams.push(seam)
      }
    }
  }
  place()

  const watch = new ResizeObserver(place)
  watch.observe(host)
  if (panel) watch.observe(panel)
  if (head) head.dataset.lit = ''

  const rect = plate.getBoundingClientRect()
  const x = options.at ? options.at.x - rect.left : 40
  const y = options.at ? options.at.y - rect.top : 16
  const reach =
    Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y)) + 12

  if (!calm) {
    open(plate, x, y, reach, panel ? 10 : 0, panel ? 520 : 620)
    if (well) {
      const row = parseFloat(well.style.top) || 0
      open(well, x - EDGE, y - row, reach, 0, 520, 150)
    }
    ride(target, options.at ?? { x: rect.left + 40, y: rect.top + 16 })
  }

  let out = false
  const putOut = () => {
    if (out) return
    out = true
    clearTimeout(timer)
    watch.disconnect()
    window.removeEventListener('pointermove', onMove)

    const done = () => {
      plate.remove()
      if (head) delete head.dataset.lit
      for (const seam of seams) delete seam.dataset.lit
    }
    if (calm || !plate.isConnected) return done()
    // The words lose the ink as the plate shrinks back under them.
    if (head) head.dataset.lit = 'leaving'
    const leaving = well
      ? well.animate([{}, { inset: '0px', borderRadius: '14px' }], {
          duration: 380,
          easing: 'cubic-bezier(.5,0,.2,1)',
          fill: 'forwards',
        })
      : plate.animate(
          [
            { clipPath: `circle(${reach}px at ${x}px ${y}px)` },
            { clipPath: `circle(0px at ${x}px ${y}px)` },
          ],
          {
            duration: 460,
            easing: 'cubic-bezier(.6,0,.5,1)',
            fill: 'forwards',
          },
        )
    leaving.onfinish = done
    leaving.oncancel = done
  }

  let timer = setTimeout(putOut, options.lifeMs)

  // You went there yourself, so it has done its job.
  const lit = performance.now()
  let was: boolean | null = null
  const onMove = (event: PointerEvent) => {
    if (!panel) return
    const box = plate.getBoundingClientRect()
    const inside =
      event.clientX > box.left &&
      event.clientX < box.right &&
      event.clientY > box.top &&
      event.clientY < box.bottom &&
      !(event.target as Element | null)?.closest?.('.assistant')
    if (was === false && inside && performance.now() - lit > 900) {
      window.removeEventListener('pointermove', onMove)
      clearTimeout(timer)
      timer = setTimeout(putOut, 700)
    }
    was = inside
  }
  window.addEventListener('pointermove', onMove)

  return putOut
}

/** Colour opening out from a point, as a circle that grows. */
function open(
  element: HTMLElement,
  x: number,
  y: number,
  reach: number,
  start: number,
  duration: number,
  delay = 0,
): void {
  element.animate(
    [
      { clipPath: `circle(${start}px at ${x}px ${y}px)` },
      { clipPath: `circle(${reach}px at ${x}px ${y}px)` },
    ],
    { duration, delay, easing: WAVE, fill: 'backwards' },
  )
}

/** What is on the panel lifts a little as the wave goes under it. */
function ride({ host, panel, body }: LitTarget, at: Point): void {
  const riders = (body ?? panel ?? host).querySelectorAll<HTMLElement>(
    panel ? 'tbody tr, .cm-line' : '.rounded-board',
  )
  const frame = host.getBoundingClientRect()
  let count = 0
  for (const rider of riders) {
    const box = rider.getBoundingClientRect()
    if (!box.height || box.top > frame.bottom || box.bottom < frame.top) {
      continue
    }
    if (++count > 44) break
    const away = Math.hypot(
      box.left + Math.min(box.width, 80) / 2 - at.x,
      box.top + box.height / 2 - at.y,
    )
    for (const element of [rider, ...onCard(rider, box)]) {
      element.animate(
        [
          { translate: '0 0' },
          { translate: panel ? '0 -4px' : '0 -7px', offset: 0.35 },
          { translate: '0 1px', offset: 0.72 },
          { translate: '0 0' },
        ],
        {
          duration: 360,
          delay: Math.min(420, away / (panel ? 2.1 : 3.4)),
          easing: 'ease-out',
        },
      )
    }
  }
}

/** On a workspace the panels lie on their card without being inside it. */
function onCard(card: HTMLElement, box: DOMRect): Array<Element> {
  if (!card.classList.contains('board-card')) return []
  return [...card.parentElement!.children].filter((element) => {
    if (element.classList.contains('board-card')) return false
    const { left, width } = element.getBoundingClientRect()
    const middle = left + width / 2
    return middle > box.left && middle < box.right
  })
}

/**
 * The drop: out of the word, over in one arc, and it lands on its tail. Two
 * wrappers so the way across and the way up and down keep their own curves,
 * which is what makes it fall rather than slide.
 */
export function flyDrop(
  from: Point,
  to: Point,
  onLand: () => void,
): () => void {
  if (prefersReducedMotion()) {
    onLand()
    return () => {}
  }
  const across = document.createElement('div')
  across.className = 'lit-drop'
  across.setAttribute('aria-hidden', 'true')
  const upDown = document.createElement('div')
  const drop = document.createElement('i')
  upDown.append(drop)
  across.append(upDown)
  across.style.left = `${from.x - 11}px`
  across.style.top = `${from.y - 11}px`
  document.body.append(across)

  const dx = to.x - from.x
  const dy = to.y - from.y
  const far = Math.hypot(dx, dy)
  const duration = Math.min(620, 330 + far * 0.28)
  const rise = Math.max(
    8,
    Math.min(120, far * 0.16, Math.min(from.y, to.y) - 18),
  )
  const top = Math.min(0, dy) - rise
  // Where the arc turns, so that it falls as fast as it rose.
  const turn = Math.sqrt(-top) / (Math.sqrt(-top) + Math.sqrt(dy - top))

  across.animate(
    [{ transform: 'none' }, { transform: `translateX(${dx}px)` }],
    { duration, easing: 'cubic-bezier(.35,.1,.6,.95)', fill: 'forwards' },
  )
  const fall = upDown.animate(
    [
      { transform: 'none', easing: 'cubic-bezier(.2,.6,.4,1)' },
      {
        transform: `translateY(${top}px)`,
        offset: turn,
        easing: 'cubic-bezier(.6,0,.85,.45)',
      },
      { transform: `translateY(${dy}px)` },
    ],
    { duration, fill: 'forwards' },
  )
  drop.animate(
    [
      { transform: 'scale(.3)' },
      {
        transform: `rotate(${dx > 0 ? 18 : -18}deg) scale(1.15,.9)`,
        offset: Math.min(0.25, turn / 2),
      },
      { transform: 'none', offset: turn },
      { transform: 'scale(.82,1.25)' },
    ],
    { duration, fill: 'forwards' },
  )

  let landed = false
  const land = () => {
    if (landed) return
    landed = true
    across.remove()
    onLand()
  }
  fall.onfinish = land
  return () => {
    landed = true
    across.remove()
  }
}

/** The middle of an element, on screen. */
export function middleOf(element: Element): Point {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}
