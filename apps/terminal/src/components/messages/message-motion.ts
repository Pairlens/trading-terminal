// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A square tile rises and opens into the message. When its time is up it
 * closes back into the tile, and the tile flies to the place where you find
 * the same thing later: your trades, or a page on the rail.
 *
 * Every function here takes the nodes and what the message says, animates, and
 * keeps nothing. Where a message rests in the pile is `lay()` in messages.tsx.
 */
import {
  BellRing,
  Check,
  Download,
  OctagonX,
  TriangleAlert,
  Undo2,
} from 'lucide-react'

import type { Message, MessageHome } from '@/lib/messages'

import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** The three boxes of a message: where it stands, what clips it, what it says. */
export type MessageNodes = {
  stand: HTMLElement
  card: HTMLElement
  body: HTMLElement
}

/** Where on the screen the messages are: beside the rail, or a phone's top row. */
export type MessagePlace = 'corner' | 'top'

const OPEN = 'cubic-bezier(.2,.9,.25,1)'
const IN_OUT = 'cubic-bezier(.6,0,.3,1)'
const SPRING = 'cubic-bezier(.24,1.35,.4,1)'

const ROW = 64
const RADIUS = 18
const WHOLE = `inset(0px 0px 0px 0px round ${RADIUS}px)`
const PARTS = '.msg-text,.msg-side,.msg-steps,.msg-below'

const tileOf = (nodes: MessageNodes) =>
  nodes.body.querySelector<HTMLElement>('.msg-tile')

/** The message cut down to its tile, with the padding around it. */
function closed({ card, body }: MessageNodes): string {
  const tile = body.querySelector<HTMLElement>('.msg-tile')?.offsetWidth ?? 44
  const right = Math.max(0, card.offsetWidth - tile - 20)
  const bottom = Math.max(0, card.offsetHeight - ROW)
  return `inset(0px ${right}px ${bottom}px 0px round ${RADIUS}px)`
}

function parts(nodes: MessageNodes): Array<HTMLElement> {
  return [...nodes.body.querySelectorAll<HTMLElement>(PARTS)]
}

/** The mark on the tile does what the message is about. */
function liven(nodes: MessageNodes, message: Message): void {
  const tile = tileOf(nodes)
  const mark = tile?.firstElementChild
  if (!tile || !mark) return
  const delay = 330

  if (
    message.pictureShape === 'coin' &&
    (message.look === 'buy' || message.look === 'sell')
  ) {
    tile.animate(
      [
        { transform: 'perspective(200px) rotateY(0)' },
        { transform: 'perspective(200px) rotateY(720deg)' },
      ],
      { duration: 900, delay: 120, easing: 'cubic-bezier(.15,.8,.3,1)' },
    )
    return
  }
  switch (message.icon) {
    case BellRing:
      mark.animate(
        [0, -24, 20, -15, 10, -5, 0].map((a) => ({
          transform: `rotate(${a}deg)`,
        })),
        { duration: 950, delay, easing: 'ease-out' },
      )
      return
    case OctagonX:
    case TriangleAlert:
      tile.animate(
        [0, -5, 5, -4, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })),
        { duration: 360, delay },
      )
      return
    case Check:
      for (const path of mark.querySelectorAll('path')) {
        path.animate(
          [
            { strokeDasharray: '30', strokeDashoffset: 30 },
            { strokeDasharray: '30', strokeDashoffset: 0 },
          ],
          { duration: 340, delay, fill: 'backwards', easing: OPEN },
        )
      }
      return
    case Download:
      mark.animate(
        [
          { transform: 'translateY(-22px)' },
          { transform: 'translateY(2px)', offset: 0.7 },
          { transform: 'none' },
        ],
        { duration: 420, delay: 160, easing: OPEN, fill: 'backwards' },
      )
      return
    case Undo2:
      mark.animate([{ transform: 'rotate(200deg)' }, { transform: 'none' }], {
        duration: 520,
        delay: 160,
        easing: OPEN,
        fill: 'backwards',
      })
  }
}

export function enter(
  nodes: MessageNodes,
  message: Message,
  place: MessagePlace,
): void {
  if (prefersReducedMotion()) {
    nodes.stand.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 })
    return
  }
  const { card } = nodes
  const duration = 620
  card.animate(
    [
      { transform: `translateY(${place === 'top' ? -90 : 100}px)` },
      { transform: 'none' },
    ],
    { duration: 400, easing: SPRING },
  )
  card.animate(
    [
      { clipPath: closed(nodes) },
      { clipPath: closed(nodes), offset: 0.36, easing: OPEN },
      { clipPath: WHOLE },
    ],
    { duration },
  )
  parts(nodes).forEach((part, i) =>
    part.animate(
      [
        { opacity: 0, transform: 'translateX(-14px)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 300,
        delay: duration * 0.42 + i * 45,
        easing: OPEN,
        fill: 'backwards',
      },
    ),
  )
  liven(nodes, message)
}

/** The mark that takes a message in moves, and shows its colour for a moment. */
function nod(home: HTMLElement, color: string | undefined): void {
  home.animate(
    [
      { scale: 1 },
      { scale: 1.3, offset: 0.28 },
      { scale: 0.9, offset: 0.6 },
      { scale: 1 },
    ],
    { duration: 440, easing: 'ease-out' },
  )
  // The open page's mark already wears it.
  if (!color || home.getAttribute('aria-current') === 'page') return
  const worn = { backgroundColor: color, color: 'var(--ink)' }
  home.animate([worn, { ...worn, offset: 0.45 }, {}], {
    duration: 1100,
    easing: 'ease-out',
  })
}

/** The place a message closes into, when it is on the screen right now. */
export function homeOf(home: MessageHome | undefined): HTMLElement | null {
  if (!home) return null
  const node = document.querySelector<HTMLElement>(
    `[data-message-home="${home}"]`,
  )
  return node && node.getClientRects().length > 0 ? node : null
}

export function leave(
  nodes: MessageNodes,
  message: Message,
  place: MessagePlace,
  tucked: boolean,
  done: () => void,
): void {
  const { stand, card, body } = nodes
  stand.inert = true
  stand.style.pointerEvents = 'none'

  if (message.leaving === 'swiped') {
    // It is already on its way out under the finger: see `throwOut`.
    if (stand.dataset.thrown === undefined) done()
    return
  }
  if (prefersReducedMotion() || tucked) {
    stand.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 150,
      fill: 'forwards',
    }).onfinish = done
    return
  }

  stand.style.zIndex = '80'
  for (const part of parts(nodes)) {
    part.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 130,
      fill: 'forwards',
    })
  }
  card.querySelector<HTMLElement>('.msg-fill')?.remove()
  card.animate([{ clipPath: WHOLE }, { clipPath: closed(nodes) }], {
    duration: 250,
    easing: IN_OUT,
    fill: 'forwards',
  }).onfinish = () => {
    const home = homeOf(message.home)
    if (!home) {
      card.animate(
        [
          { transform: 'none' },
          { transform: `translateY(${place === 'top' ? -110 : 120}px)` },
        ],
        {
          duration: 230,
          easing: 'cubic-bezier(.5,0,.9,.6)',
          fill: 'forwards',
        },
      ).onfinish = done
      return
    }
    const from = body.getBoundingClientRect()
    const to = home.getBoundingClientRect()
    const dx = to.left + to.width / 2 - from.left - ROW / 2
    const dy = to.top + to.height / 2 - from.top - ROW / 2
    const small = Math.min(0.62, to.height / ROW)
    const duration = 300 + Math.min(220, Math.hypot(dx, dy) * 0.35)
    card.style.transformOrigin = `${ROW / 2}px ${ROW / 2}px`
    // Two curves, one per axis, so it flies in an arc and not along a ruler.
    card.animate([{ translate: '0 0' }, { translate: `${dx}px 0` }], {
      duration,
      easing: 'cubic-bezier(.3,0,.5,1)',
      fill: 'forwards',
    })
    card.animate(
      [
        { transform: 'none' },
        { transform: `translateY(${dy}px) scale(${small})` },
      ],
      { duration, easing: 'cubic-bezier(.55,0,.45,1)', fill: 'forwards' },
    ).onfinish = () => {
      nod(home, message.color)
      done()
    }
  }
}

/** Thrown off the screen by hand. */
export function throwOut(
  nodes: MessageNodes,
  place: MessagePlace,
  moved: number,
  done: () => void,
): void {
  const axis = place === 'top' ? 'Y' : 'X'
  const out = place === 'top' ? -140 : -(nodes.card.offsetWidth + 110)
  nodes.stand.dataset.thrown = ''
  nodes.card.style.transform = ''
  nodes.card.animate(
    [
      { transform: `translate${axis}(${moved}px)` },
      { transform: `translate${axis}(${out}px)` },
    ],
    {
      duration: prefersReducedMotion() ? 1 : 200,
      easing: 'ease-in',
      fill: 'forwards',
    },
  ).onfinish = done
}

/** Let go too early: it swings back. */
export function putBack({ card }: MessageNodes): void {
  const from = card.style.transform
  card.style.transform = ''
  if (!from || prefersReducedMotion()) return
  card.animate([{ transform: from }, { transform: 'none' }], {
    duration: 300,
    easing: SPRING,
  })
}

/** The same message, saying something else. */
export function turn(
  nodes: MessageNodes,
  was: Message,
  now: Message,
  place: MessagePlace,
  heightBefore: number,
): void {
  if (prefersReducedMotion()) return
  const { card, body } = nodes
  const grown = body.offsetHeight - heightBefore
  if (grown > 0) {
    card.animate(
      [
        {
          clipPath:
            place === 'top'
              ? `inset(0px 0px ${grown}px 0px round ${RADIUS}px)`
              : `inset(${grown}px 0px 0px 0px round ${RADIUS}px)`,
        },
        { clipPath: WHOLE },
      ],
      { duration: 300, easing: OPEN },
    )
  }
  // Pinned to the bottom, a taller message would jump up by the difference.
  if (place === 'corner' && grown !== 0) {
    body.animate(
      [{ transform: `translateY(${grown}px)` }, { transform: 'none' }],
      { duration: 300, easing: OPEN },
    )
  }
  if (was.icon !== now.icon || was.color !== now.color) {
    tileOf(nodes)?.animate([{ scale: 0.5 }, { scale: 1 }], {
      duration: 320,
      easing: SPRING,
    })
    liven(nodes, now)
  }
  if (was.title !== now.title) {
    body.querySelector('.msg-title')?.animate(
      [
        { opacity: 0, transform: 'translateY(9px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 260, easing: OPEN },
    )
  }
  const steps = now.steps ?? []
  const before = was.steps ?? []
  const lines = body.querySelectorAll<HTMLElement>('.msg-steps > li')
  if (steps.length > before.length) {
    lines[lines.length - 1]?.animate(
      [
        { opacity: 0, transform: 'translateX(-12px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 280, easing: OPEN },
    )
  }
  steps.forEach((step, i) => {
    if (step.state === 'going' || before[i]?.state === step.state) return
    lines[i]
      ?.querySelector('i')
      ?.animate([{ scale: 0 }, { scale: 1 }], { duration: 300, easing: SPRING })
  })
}
