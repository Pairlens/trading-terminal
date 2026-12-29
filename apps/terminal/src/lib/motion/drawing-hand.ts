// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The assistant draws in front of you. Its bubble leaves the conversation,
 * puts its tail on the chart like the nib of a pen, and what it adds comes out
 * under it. Several things in a row are drawn one after the other by the same
 * hand, and then it goes home.
 *
 * Only the picture waits for the hand. What is drawn is on the chart from the
 * start, for everybody who asks, and `show(1)` always comes in the end.
 */
import { middleOf } from './light-up'
import { prefersReducedMotion } from './reduced-motion'
import { kick } from './travel'
import type { Point } from './light-up'

export type HandJob = {
  /**
   * Shows this much of it, from 0 to 1. Answers where the nib is, on the page,
   * or null when nothing of it can be seen.
   */
  show: (share: number) => Point | null
  /** What it is drawn on. Null once that is gone. */
  surface: () => HTMLElement | null
  ms: number
  /** Something is written, and a pen that writes goes up and down. */
  writes?: boolean
}

const SIZE = 22
/** How long the hand waits for more, and how long while the AI still works. */
const LINGER_MS = 500
const LINGER_AT_WORK_MS = 2600
/** Somebody is on another tab. Longer than this, and it is simply there. */
const PATIENCE_MS = 10 * 60_000
const LOOK_AGAIN_MS = 350
/** A tab that has just come up is still moving. */
const SETTLE_MS = 450
/** Further than this in one frame, and the pen was lifted. */
const LIFTED = 28

/** The assistant while an answer is on its way. */
const AT_WORK = '.assistant-window .assistant-mark[data-busy]'
/** Where it comes from and goes back to: at work in the chat, or its button. */
const HOMES = [
  AT_WORK,
  '[data-assistant-bubble-core]',
  '[data-tab-icon="copilot"]',
]

const waiting: Array<HandJob> = []

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

/** The more there is still to do, the faster it goes. */
const inHurry = (ms: number): number =>
  Math.max(240, ms / (1 + 0.4 * Math.min(8, waiting.length)))

const swing = (t: number): number => (1 - Math.cos(Math.PI * t)) / 2

/**
 * Calls `draw` with 0 to 1, frame by frame. It may answer how much faster than
 * usual the next frame may come.
 */
const during = (
  ms: number,
  draw: (t: number) => number | void,
): Promise<void> =>
  new Promise((resolve) => {
    let last = performance.now()
    let t = 0
    let rate = 1
    const frame = (now: number) => {
      t = Math.min(1, t + (Math.max(0, now - last) / ms) * rate)
      last = now
      rate = draw(t) ?? 1
      if (t < 1) requestAnimationFrame(frame)
      else resolve()
    }
    requestAnimationFrame(frame)
  })

function home(): Element | null {
  for (const selector of HOMES) {
    for (const element of document.querySelectorAll(selector)) {
      const { x, y } = middleOf(element)
      const seen = element.checkVisibility?.({ visibilityProperty: true })
      const inWindow =
        x > 0 && y > 0 && x < window.innerWidth && y < window.innerHeight
      if (seen !== false && inWindow) return element
    }
  }
  return null
}

/** Under the assistant's own window, which may lie over the chart. */
const isCovered = ({ x, y }: Point): boolean =>
  Boolean(document.elementFromPoint(x, y)?.closest('.assistant-window'))

/** Nothing lies over most of it: no other tab, no dialog, no other page. */
function isInView(surface: HTMLElement | null): boolean {
  if (!surface || document.hidden) return false
  const { left, top, width, height } = surface.getBoundingClientRect()
  if (width < 40 || height < 40) return false
  return [0.2, 0.5, 0.8].some((across) => {
    const found = document.elementFromPoint(
      left + width * across,
      top + height * 0.4,
    )
    return found !== null && surface.contains(found)
  })
}

type Hand = ReturnType<typeof takeHand>

function takeHand(from: Point) {
  const node = document.createElement('i')
  node.className = 'drawing-hand'
  node.setAttribute('aria-hidden', 'true')
  document.body.append(node)

  // Where the nib is: under the bubble, on the left.
  let at = { x: from.x - SIZE / 2, y: from.y + SIZE / 2 }
  let lean = 0
  const place = (turn: number, wide = 1, tall = 1) => {
    node.style.transform = `translate(${at.x}px, ${at.y}px) rotate(${turn}deg) scale(${wide}, ${tall})`
  }
  place(0)

  /** Over in an arc, to a place that may move on the way. */
  const jump = async (to: () => Point, rise = 1): Promise<void> => {
    const start = at
    const first = to()
    const far = Math.hypot(first.x - start.x, first.y - start.y)
    if (far < 2) return
    node.style.zIndex = ''
    const lift =
      rise * Math.max(8, Math.min(110, far * 0.18, Math.min(start.y, first.y)))
    const side = first.x > start.x ? 1 : -1
    await during(inHurry(Math.min(560, 170 + far * 0.4)), (t) => {
      const end = to()
      const way = swing(t)
      const up = Math.sin(Math.PI * t)
      at = {
        x: start.x + (end.x - start.x) * way,
        y: start.y + (end.y - start.y) * way - lift * up,
      }
      lean = 14 * side * up
      place(lean, 1 - 0.1 * up, 1 + 0.1 * up)
    })
  }

  return {
    jump,
    /** The nib is pressed on the chart, which is under the open window. */
    press: () => {
      node.style.zIndex = '39'
      return during(170, (t) => {
        const deep = Math.sin(Math.PI * t)
        place(0, 1 + 0.2 * deep, 1 - 0.26 * deep)
      })
    },
    /** Lifted, so that what it drew can be read, and thinking. */
    rest: (from: Point, sinceMs: number) => {
      const up = swing(Math.min(1, sinceMs / 220))
      const bob = Math.sin(sinceMs / 260) * 2.5
      at = { x: from.x + 5 * up, y: from.y - (13 + bob) * up }
      lean = -8 * up
      place(lean)
    },
    where: () => at,
    draw: async ({ show, ms, writes }: HandJob): Promise<void> => {
      let slip = { x: 0, y: 0 }
      let last: Point | null = null
      await during(ms, (t) => {
        const nib = show(swing(t))
        if (!nib) return 1
        // From the end of one line to the start of the next it is lifted.
        if (last && Math.hypot(nib.x - last.x, nib.y - last.y) > LIFTED) {
          slip = { x: at.x - nib.x, y: at.y - nib.y }
        } else {
          slip = { x: slip.x * 0.78, y: slip.y * 0.78 }
        }
        const speed = last ? nib.x - last.x : 0
        last = nib
        const above = Math.min(12, Math.hypot(slip.x, slip.y) * 0.3)
        at = { x: nib.x + slip.x, y: nib.y + slip.y - above }
        lean += (Math.max(-16, Math.min(16, speed * 1.4)) - lean) * 0.2
        place(lean + (writes ? Math.sin(t * ms * 0.045) * 7 : 0))
        // Nobody has to wait for what nobody sees.
        return isCovered(nib) ? 3 : 1
      })
    },
    /** Back into the bubble it came from, or away when that is gone. */
    leave: async (): Promise<void> => {
      const door = home()
      if (door) {
        let there = middleOf(door)
        await jump(() => {
          // What was at work in the chat may be done, and gone, by now.
          if (door.isConnected) there = middleOf(door)
          return { x: there.x - SIZE / 2, y: there.y + SIZE / 2 }
        })
        kick(door, 3)
      } else {
        await during(180, (t) => place(lean, 1 - t, 1 - t))
      }
      node.remove()
    },
  }
}

let isBusy = false

/** The next job, or none when nobody asks for more in a while. */
async function nextJob(hand: Hand | null): Promise<HandJob | undefined> {
  const from = hand?.where()
  const start = performance.now()
  while (waiting.length === 0) {
    const since = performance.now() - start
    const most = document.querySelector(AT_WORK) ? LINGER_AT_WORK_MS : LINGER_MS
    if (!hand || !from || document.hidden || since > most) return undefined
    hand.rest(from, since)
    await nextFrame()
  }
  return waiting.shift()
}

/** Resolves once somebody can watch. False when that takes too long. */
async function whenInView(job: HandJob): Promise<boolean> {
  if (isInView(job.surface())) return true
  const until = Date.now() + PATIENCE_MS
  while (Date.now() < until && job.surface()) {
    await sleep(LOOK_AGAIN_MS)
    if (isInView(job.surface())) {
      await sleep(SETTLE_MS)
      return true
    }
  }
  return false
}

async function work(): Promise<void> {
  let hand: Hand | null = null
  let job = waiting.shift()
  while (job) {
    const { show } = job
    try {
      if (!isInView(job.surface())) {
        await hand?.leave()
        hand = null
      }
      const start = (await whenInView(job)) ? show(0) : null
      if (start) {
        const door = home()
        hand ??= takeHand(door ? middleOf(door) : start)
        await hand.jump(() => show(0) ?? start)
        await hand.press()
        await hand.draw({ ...job, ms: inHurry(job.ms) })
      }
    } catch {
      // The chart went away under it. The drawing itself is saved.
    } finally {
      show(1)
    }
    job = await nextJob(hand)
  }
  await hand?.leave()
}

/** Whether there is anybody to draw for. Without, things are simply there. */
export const canDrawByHand = (): boolean =>
  typeof document !== 'undefined' && !prefersReducedMotion()

/** Puts it in line. `show(0)` must have been called before it was added. */
export function drawByHand(job: HandJob): void {
  waiting.push(job)
  if (isBusy) return
  isBusy = true
  const start = (): Promise<void> =>
    // One that came while the hand was on its way home.
    work().then(() => (waiting.length > 0 ? start() : undefined))
  void start().finally(() => {
    isBusy = false
  })
}
