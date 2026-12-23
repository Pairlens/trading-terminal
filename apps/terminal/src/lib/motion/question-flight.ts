// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A question and its row in the list of conversations are the same thing, so
 * one turns into the other: the big block shrinks into the row when the list
 * opens, and a picked row grows back into the question.
 */
type Box = { left: number; top: number; width: number; height: number }

const SPRING = 'cubic-bezier(.3,1.14,.4,1)'

/** Where an element is inside another, whatever scale either is drawn at. */
export function boxIn(frame: HTMLElement, element: Element): Box {
  const a = frame.getBoundingClientRect()
  const b = element.getBoundingClientRect()
  const scale = a.width / frame.offsetWidth || 1
  return {
    left: (b.left - a.left) / scale,
    top: (b.top - a.top) / scale,
    width: b.width / scale,
    height: b.height / scale,
  }
}

const BLOCK = '24px 24px 24px 7px'
const ROW = '12px'

const place = (box: Box, borderRadius: string): Keyframe => ({
  left: `${box.left}px`,
  top: `${box.top}px`,
  width: `${box.width}px`,
  height: `${box.height}px`,
  borderRadius,
})

export function flyQuestion(
  frame: HTMLElement,
  options: {
    from: Box
    to: Box
    /** 'row' shrinks into the list, 'block' grows out of it. */
    into: 'row' | 'block'
    question: string
    name: string
    onLanded: () => void
  },
): void {
  const { from, to, into, question, name, onLanded } = options
  const grows = into === 'block'
  const ghost = document.createElement('div')
  ghost.className = 'assistant-flight'
  ghost.setAttribute('aria-hidden', 'true')
  const big = document.createElement('b')
  big.textContent = question
  big.style.width = `${(grows ? to : from).width - 36}px`
  const small = document.createElement('b')
  small.textContent = name
  ghost.append(big, small)
  frame.append(ghost)

  const timing: KeyframeAnimationOptions = {
    duration: grows ? 400 : 380,
    fill: 'both',
  }
  const scale: Array<Keyframe> = [
    { transform: 'none' },
    { transform: 'scale(.62)' },
  ]
  big.animate(grows ? scale.reverse() : scale, { ...timing, easing: SPRING })
  big.animate(
    grows
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 1 }]
      : [{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }],
    timing,
  )
  small.animate(
    grows
      ? [{ opacity: 1 }, { opacity: 0, offset: 0.22 }, { opacity: 0 }]
      : [
          { opacity: 0 },
          { opacity: 0, offset: 0.3 },
          { opacity: 1, offset: 0.55 },
          { opacity: 1 },
        ],
    timing,
  )
  const flight = ghost.animate(
    [place(from, grows ? ROW : BLOCK), place(to, grows ? BLOCK : ROW)],
    { ...timing, easing: SPRING },
  )
  const land = () => {
    ghost.remove()
    onLanded()
  }
  flight.onfinish = land
  flight.oncancel = land
}
