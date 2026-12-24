// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The movements the AI switch is made of. All of them stand aside for reduced
 * motion, where a change is only a change.
 */
import { useLayoutEffect, useRef } from 'react'

import type { ComponentPropsWithoutRef } from 'react'
import { boxIn } from '@/lib/motion/question-flight'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** Settles a hair past where it is going. */
export const SETTLE = 'cubic-bezier(.3,1.14,.4,1)'

export function play(
  element: Element | null | undefined,
  frames: Array<Keyframe>,
  duration: number,
  options?: KeyframeAnimationOptions,
): Animation | null {
  if (!element || prefersReducedMotion()) return null
  return element.animate(frames, {
    duration,
    easing: SETTLE,
    fill: 'backwards',
    ...options,
  })
}

/** The chip squashes when something lands on it. */
export function bump(chip: Element | null): void {
  play(
    chip,
    [
      { transform: 'none' },
      { transform: 'scale(1.08,.88)', offset: 0.3 },
      { transform: 'scale(.97,1.05)', offset: 0.62 },
      { transform: 'none' },
    ],
    340,
    { easing: 'ease-out' },
  )
}

/**
 * A logo goes from one place to another inside the window, and is gone from
 * both while it is on its way.
 */
export function flyLogo(
  from: HTMLElement | null | undefined,
  to: HTMLElement | null | undefined,
  options: { hide: HTMLElement; onLanded?: () => void },
): void {
  const frame = to?.closest<HTMLElement>('.assistant')
  if (!from || !to || !frame || prefersReducedMotion()) {
    options.onLanded?.()
    return
  }
  const a = boxIn(frame, from)
  const z = boxIn(frame, to)
  const ghost = document.createElement('span')
  ghost.className = 'ai-logo-flight'
  ghost.setAttribute('aria-hidden', 'true')
  ghost.append(...[...from.childNodes].map((node) => node.cloneNode(true)))
  frame.append(ghost)

  const size = Math.max(a.width, z.width)
  ghost.style.width = `${a.width}px`
  ghost.style.height = `${a.width}px`
  const at = (x: number, y: number, width: number) =>
    `translate(${x}px,${y}px) scale(${width / (a.width || 1)})`
  options.hide.style.visibility = 'hidden'
  const flight = ghost.animate(
    [
      { transform: at(a.left, a.top, a.width) },
      {
        transform: at(
          (a.left + z.left) / 2 + 10,
          (a.top + z.top) / 2,
          size * 1.1,
        ),
        offset: 0.5,
      },
      { transform: at(z.left, z.top, z.width) },
    ],
    { duration: 300, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' },
  )
  const land = () => {
    ghost.remove()
    options.hide.style.visibility = ''
    options.onLanded?.()
  }
  flight.onfinish = land
  flight.oncancel = land
}

/** Words that roll over when they change, up or down. */
export function Roll({
  text,
  down = false,
  by = 65,
  ...props
}: {
  text: string
  down?: boolean
  /** How far it travels, in percent of its own height. */
  by?: number
} & Omit<ComponentPropsWithoutRef<'span'>, 'children'>) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(text)
  useLayoutEffect(() => {
    if (shown.current === text) return
    const first = shown.current === ''
    shown.current = text
    if (first) return
    play(
      ref.current,
      [
        { transform: `translateY(${down ? -by : by}%)`, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      240,
    )
  }, [text, down, by])
  return (
    <span ref={ref} {...props}>
      {text}
    </span>
  )
}
