// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A key being checked: it runs between the assistant and the provider until
 * the answer is in.
 *
 * It starts with the press, so it covers the wait and never adds to it, and it
 * keeps moving however long the answer takes. Yes, and the provider jumps into
 * the assistant. No, and it throws the key back.
 *
 * The track is `<CourierTrack>` (`components/ai/courier-track.tsx`). For a
 * field, only the NUMBER of characters in it is read, never what they are.
 */
import { prefersReducedMotion } from './reduced-motion'
import { shake } from './travel'
import { haptic } from '@/lib/haptics'

const LEG_MS = 340
const MOST_DOTS = 60
const LAND = 'cubic-bezier(0.2, 0.9, 0.2, 1)'

export type Courier = {
  /** The answer is yes. Resolves when the provider is in the assistant. */
  accept: () => Promise<void>
  /** The answer is no. Resolves when the field is as it was. */
  reject: () => Promise<void>
  /** Nobody is waiting for the answer any more. */
  stop: () => void
}

const squash = (el: Element, delay = 0) =>
  el.animate(
    [{ scale: '0' }, { scale: '1.12 0.92', offset: 0.7 }, { scale: '1' }],
    { duration: 260, delay, easing: 'ease-out', fill: 'backwards' },
  )

const bump = (el: Element, way: number) =>
  el.animate(
    [
      { translate: '0 0', scale: '1' },
      { translate: `${5 * way}px 0`, scale: '0.88 1.1', offset: 0.35 },
      { translate: `${-2 * way}px 0`, scale: '1.05 0.97', offset: 0.7 },
      { translate: '0 0', scale: '1' },
    ],
    { duration: 230, easing: 'ease-out' },
  )

export function courier(
  track: HTMLElement,
  field?: HTMLInputElement | null,
): Courier {
  const part = (name: string) =>
    track.querySelector<HTMLElement>(`[data-part="${name}"]`)
  const home = part('assistant')
  const there = part('provider')
  const key = part('key')
  const icon = key?.firstElementChild ?? null
  const line = part('line')

  const settle = () => {
    delete track.dataset.on
    for (const a of track.getAnimations({ subtree: true })) a.cancel()
    if (field) {
      field.style.color = ''
      field.style.caretColor = ''
    }
  }

  if (!home || !there || !key || !icon || !line) {
    return {
      accept: () => Promise.resolve(),
      reject: () => Promise.resolve(),
      stop: () => {},
    }
  }

  track.dataset.on = ''
  if (field) {
    field.style.color = 'transparent'
    field.style.caretColor = 'transparent'
  }

  let at = 0
  const place = (lean = 0) => {
    const size = key.offsetWidth
    const from = home.offsetLeft + home.offsetWidth + size / 3
    const to = there.offsetLeft - size * 1.33
    const hop = Math.sin(at * Math.PI) * -7
    key.style.transform = `translate(${from + (to - from) * at}px, ${hop}px) rotate(${lean}deg)`
  }

  if (prefersReducedMotion()) {
    at = 0.5
    place()
    const done = () => {
      settle()
      return Promise.resolve()
    }
    return { accept: done, reject: done, stop: settle }
  }

  haptic('selection')
  squash(home)
  squash(there, 60)
  line.animate([{ scale: '0 1' }, { scale: '1 1' }], {
    duration: 260,
    delay: 60,
    easing: LAND,
    fill: 'backwards',
  })

  // The dots you see in the field are what the key is made of.
  let wait = 60
  if (field && field.type === 'password' && field.value) {
    const style = getComputedStyle(field)
    const pen = document.createElement('canvas').getContext('2d')
    if (pen)
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const step = pen?.measureText('\u2022').width ?? 6
    const count = Math.min(MOST_DOTS, field.value.length)
    const start = parseFloat(style.paddingLeft) + step / 2
    const end = home.offsetLeft + home.offsetWidth + key.offsetWidth * 0.8
    for (let i = 0; i < count; i += 1) {
      const dot = document.createElement('i')
      dot.dataset.part = 'dot'
      track.append(dot)
      const run = dot.animate(
        [
          { transform: `translateX(${start + i * step}px)` },
          { transform: `translate(${end}px, ${(i % 2 ? 1 : -1) * 3}px)` },
        ],
        {
          duration: 170,
          delay: (i * 90) / count,
          easing: 'cubic-bezier(0.5, 0, 0.6, 1)',
          fill: 'both',
        },
      )
      run.finished.catch(() => {}).then(() => dot.remove())
    }
    wait = 210
  }
  icon.animate([{ scale: '0' }, { scale: '1.5', offset: 0.6 }, {}], {
    duration: 240,
    delay: wait - 60,
    easing: 'ease-out',
    fill: 'backwards',
  })

  let frame = 0
  let arrived: (() => void) | null = null
  let last = performance.now()
  let leg = 0
  const start = last + wait + 40
  place()
  const step = (now: number) => {
    const dt = Math.min(0.034, Math.max(0, (now - last) / 1000))
    last = now
    if (arrived) {
      at = Math.min(1, at + dt * 5.5)
      place(34)
      if (at >= 1) {
        arrived()
        return
      }
    } else {
      const legs = Math.max(0, now - start) / LEG_MS
      const was = at
      at = (1 - Math.cos(Math.PI * legs)) / 2
      if (Math.floor(legs) > leg) {
        leg = Math.floor(legs)
        if (leg % 2) bump(there, 1)
        else bump(home, -1)
      }
      const speed = (at - was) / (dt || 0.016) / 5
      place(Math.max(-1, Math.min(1, speed)) * 34)
    }
    frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)

  /** Whatever the answer, it is the provider who gives it. */
  const arrive = () =>
    new Promise<void>((resolve) => {
      arrived = resolve
    })

  return {
    stop: () => {
      cancelAnimationFrame(frame)
      settle()
    },
    accept: async () => {
      await arrive()
      haptic('success')
      icon.animate(
        [
          { scale: '1', opacity: 1 },
          { scale: '0.2', translate: '12px 0', opacity: 0 },
        ],
        { duration: 110, easing: 'ease-in', fill: 'forwards' },
      )
      const way = there.offsetLeft - home.offsetLeft
      const arc: Array<Keyframe> = []
      for (let i = 0; i <= 10; i += 1) {
        const t = i / 10
        const u = t * t * (3 - 2 * t)
        arc.push({
          transform: `translate(${-way * u}px, ${-46 * Math.sin(Math.PI * t)}px) rotate(${-360 * u}deg) scale(${1 - 0.38 * u})`,
        })
      }
      line.animate([{ opacity: 0.28 }, { opacity: 0 }], {
        duration: 160,
        fill: 'forwards',
      })
      there.animate(arc, {
        duration: 330,
        delay: 70,
        easing: 'linear',
        fill: 'both',
      })
      await home
        .animate(
          [
            { scale: '1' },
            { scale: '1.12 0.9', offset: 0.55 },
            { scale: '0.92 1.12', offset: 0.8 },
            { scale: '1' },
          ],
          { duration: 330, delay: 60, easing: 'ease-out' },
        )
        .finished.catch(() => {})
      await home
        .animate(
          [
            { scale: '1' },
            { scale: '1.3 0.8' },
            { scale: '0.9 1.2' },
            { scale: '1.12' },
          ],
          { duration: 190, easing: 'ease-out', fill: 'forwards' },
        )
        .finished.catch(() => {})
    },
    reject: async () => {
      await arrive()
      haptic('error')
      shake(there)
      const from = there.offsetLeft - key.offsetWidth * 1.33
      const to = Math.min(track.offsetWidth * 0.3, 150)
      // As high as it can go and still be seen against the field.
      const lift = Math.max(10, (track.offsetHeight - key.offsetHeight) / 2)
      const fall: Array<Keyframe> = []
      for (let i = 0; i <= 12; i += 1) {
        const t = i / 12
        fall.push({
          transform: `translate(${from + (to - from) * t}px, ${-lift * Math.sin(Math.PI * t) + lift * 0.6 * t * t}px) rotate(${-620 * t}deg) scale(${1 - 0.75 * t * t * t})`,
        })
      }
      await key
        .animate(fall, {
          duration: 420,
          delay: 90,
          easing: 'cubic-bezier(0.3, 0.3, 0.7, 1)',
          fill: 'both',
        })
        .finished.catch(() => {})
      settle()
      shake(field?.parentElement)
    },
  }
}
