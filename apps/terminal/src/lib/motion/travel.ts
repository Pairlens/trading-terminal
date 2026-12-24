// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Things that cross the page. What is done jumps to where it will be found: a
 * plugin's mark into the Installed tab, a venue's logo into Accounts.
 *
 * What travels is a picture of the element, so whatever held it can close or
 * unmount on the way. Nothing travels for someone who asked for less movement.
 */
import { prefersReducedMotion } from './reduced-motion'

const SHAKE = [0, -11, 9, -6, 3, 0]
const STEPS = 18

/** A nod: it was pressed, or something landed on it. */
export function kick(element: Element | null | undefined, strength = 1): void {
  if (!element || prefersReducedMotion()) return
  const k = strength
  element.animate(
    [
      {
        translate: '0 3px',
        scale: `${1 - 0.015 * k} ${1 - 0.05 * k}`,
      },
      {
        translate: '0 -4px',
        scale: `${1 + 0.022 * k} ${1 + 0.07 * k}`,
        offset: 0.4,
      },
      {
        translate: '0 1px',
        scale: `${1 - 0.003 * k} ${1 - 0.015 * k}`,
        offset: 0.72,
      },
      { translate: '0 0', scale: '1 1' },
    ],
    { duration: 480, easing: 'ease-out' },
  )
}

/** No: it did not work. */
export function shake(element: Element | null | undefined): void {
  if (!element || prefersReducedMotion()) return
  element.animate(
    SHAKE.map((x) => ({ translate: `${x}px 0` })),
    { duration: 380, easing: 'ease-out' },
  )
}

/** Lift a picture of an element off the page, over everything else. */
export function liftOff(element: Element): { node: HTMLElement; box: DOMRect } {
  const box = element.getBoundingClientRect()
  const node = element.cloneNode(true) as HTMLElement
  node.removeAttribute('id')
  node.setAttribute('aria-hidden', 'true')
  node.inert = true
  Object.assign(node.style, {
    position: 'fixed',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    margin: '0',
    zIndex: '80',
    pointerEvents: 'none',
  })
  // The pages before the terminal are drawn in a unit of their own.
  const unit = getComputedStyle(element).getPropertyValue('--u')
  if (unit) node.style.setProperty('--u', unit)
  document.body.append(node)
  return { node, box }
}

/**
 * Jump from one element to another in an arc and shrink to its size. Resolves
 * once it has landed, or at once when nothing is to move.
 */
export async function jumpTo(
  from: Element | null | undefined,
  to: Element | null | undefined,
  options: {
    ms?: number
    spin?: number
    lift?: number
    delay?: number
    /** How long it stays where it landed. */
    stay?: number
    /** Land on one part of the target: the third of eight is `[2, 8]`. */
    slice?: [number, number]
  } = {},
): Promise<void> {
  if (!from || !to || prefersReducedMotion()) return
  const target = to.getBoundingClientRect()
  if (target.width === 0) return
  const [part, parts] = options.slice ?? [0, 1]
  const width = target.width / parts
  const { node, box } = liftOff(from)
  const dx = target.left + width * (part + 0.5) - (box.left + box.width / 2)
  const dy = target.top + target.height / 2 - (box.top + box.height / 2)
  const scale = [width / box.width, target.height / box.height]
  const { ms = 520, spin = -360, delay = 0, stay = 500 } = options
  const height = options.lift ?? Math.min(150, 30 + Math.hypot(dx, dy) * 0.16)

  const frames: Array<Keyframe> = []
  for (let i = 0; i <= STEPS; i++) {
    const at = i / STEPS
    const e = at < 0.5 ? 2 * at * at : 1 - Math.pow(-2 * at + 2, 2) / 2
    const up = height * Math.sin(Math.PI * at)
    frames.push({
      transform: `translate(${dx * e}px, ${dy * e - up}px) rotate(${spin * e}deg) scale(${1 + (scale[0] - 1) * e}, ${1 + (scale[1] - 1) * e})`,
    })
  }
  try {
    await node.animate(frames, { duration: ms, delay, fill: 'both' }).finished
    void node
      .animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: stay > 0 ? 220 : 80,
        delay: stay,
        fill: 'both',
      })
      .finished.finally(() => node.remove())
  } catch {
    // Cancelled on the way: there is nothing left to land.
    node.remove()
  }
}
