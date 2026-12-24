// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useState } from 'react'
import { boxAt, follow, wayAt } from './stage'
import type { RefObject } from 'react'
import type { Room } from './stage'

/** Open enough to be used as a whole window. It closes a little earlier than it
 * opens, so a finger resting on the edge does not make it flicker. */
const OPENS = 0.9
const CLOSES = 0.8

/** Moves `box` with the scroll of the page. `track` is the piece of page it has
 * for that, and the box stands in a sticky window inside it. Says whether the
 * box is the whole window. */
export function useStage(
  track: RefObject<HTMLElement | null>,
  box: RefObject<HTMLElement | null>,
): boolean {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const road = track.current
    const card = box.current
    const stage = card?.parentElement
    if (!road || !card || !stage) return
    // It simply is as big as the window, with nothing that grows. The CSS says
    // the same.
    if (reducedMotion()) {
      card.dataset.open = ''
      setOpen(true)
      return
    }

    let room: Room = { view: 0, gutter: 0, rest: 0, before: 0, run: 0 }
    let width = 0
    let now = { grown: 0, folded: 0, passed: 0 }
    let frame = 0
    let before = 0
    let isOpen = false

    const read = (): Room => ({
      view: stage.clientHeight,
      gutter: parseFloat(getComputedStyle(stage).paddingLeft),
      rest: room.rest,
      before: road.getBoundingClientRect().top + window.scrollY - 24,
      run: road.clientHeight - stage.clientHeight,
    })
    /** The card as the page made it, before anything here touched it. */
    const measure = () => {
      const { height, left, right, top, borderRadius } = card.style
      card.dataset.measuring = ''
      card.removeAttribute('data-open')
      Object.assign(card.style, {
        height: '',
        left: '',
        right: '',
        top: '',
        borderRadius: '',
      })
      const rest = card.offsetHeight
      Object.assign(card.style, { height, left, right, top, borderRadius })
      if (isOpen) card.dataset.open = ''
      void card.offsetHeight
      delete card.dataset.measuring
      return rest
    }

    const draw = () => {
      if (now.grown === 0) {
        // The page lays it out again, so it is never stuck at an old size.
        for (const side of [
          'height',
          'left',
          'right',
          'top',
          'border-radius',
          '--open',
          '--passed',
        ])
          card.style.removeProperty(side)
      } else {
        const { open: how, top, height, side } = boxAt(now, room)
        card.style.setProperty('--open', how.toFixed(3))
        card.style.setProperty('--passed', now.passed.toFixed(3))
        card.style.top = `${top}px`
        card.style.height = `${height}px`
        card.style.left = card.style.right = `${side}px`
        card.style.borderRadius = `calc(var(--radius-tile) * ${(1 - how).toFixed(3)})`
      }
      const how = now.grown === 0 ? 0 : boxAt(now, room).open
      const next = isOpen ? how > CLOSES : how > OPENS
      if (next !== isOpen) {
        isOpen = next
        // Here and not only in React, so it moves in this frame.
        card.toggleAttribute('data-open', next)
        setOpen(next)
      }
    }

    const step = (time: number) => {
      const ms = before ? Math.min(64, time - before) : 16
      before = time
      const to = wayAt(-road.getBoundingClientRect().top, room)
      const jump = Math.abs(to.grown - now.grown) === 1
      now = {
        grown: jump ? to.grown : follow(now.grown, to.grown, ms),
        folded: jump ? to.folded : follow(now.folded, to.folded, ms),
        passed: follow(now.passed, to.passed, ms),
      }
      draw()
      const there =
        now.grown === to.grown &&
        now.folded === to.folded &&
        now.passed === to.passed
      frame = there ? 0 : requestAnimationFrame(step)
      if (there) before = 0
    }
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(step)
    }
    const start = () => {
      width = window.innerWidth
      room.rest = measure()
      room = read()
    }
    // A phone changes the height of the window all the time while it scrolls,
    // and the card does not depend on that.
    const resize = () => {
      if (window.innerWidth === width) room = read()
      else start()
      wake()
    }

    start()
    now = wayAt(-road.getBoundingClientRect().top, room)
    draw()
    const scroll = () => {
      // The card may have grown a line since, with a font that came late.
      if (now.grown === 0 && !frame) {
        const rest = card.offsetHeight
        if (rest !== room.rest) room = { ...read(), rest }
      }
      wake()
    }
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', resize)
    }
  }, [track, box])

  return open
}
