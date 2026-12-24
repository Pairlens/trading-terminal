// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A list that changes with every letter, without jumping.
 *
 * Every row keeps its identity (`data-glide`): one that stays walks to its new
 * place, the best match grows into the big card (`data-glide-big`), what is
 * new comes up from below and what no longer fits leaves to the left.
 */
import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

type Place = {
  node: HTMLElement
  x: number
  y: number
  width: number
  height: number
  big: boolean
  face: { x: number; y: number; width: number } | null
}

const EASE = 'cubic-bezier(.25,1.2,.4,1)'
const LEAVING_AT_ONCE = 7

function measure(scroller: HTMLElement): Map<string, Place> {
  const box = scroller.getBoundingClientRect()
  const places = new Map<string, Place>()
  for (const node of scroller.querySelectorAll<HTMLElement>('[data-glide]')) {
    const at = node.getBoundingClientRect()
    const face = node
      .querySelector('[data-glide-face]')
      ?.getBoundingClientRect()
    places.set(node.dataset.glide!, {
      node,
      x: at.left - box.left,
      y: at.top - box.top + scroller.scrollTop,
      width: at.width,
      height: at.height,
      big: node.dataset.glideBig !== undefined,
      face: face
        ? {
            x: face.left - at.left,
            y: face.top - at.top,
            width: face.width,
          }
        : null,
    })
  }
  return places
}

/**
 * @param stamp  changes when the list may have moved
 * @param list   changes when it is a new list, which starts at its top
 */
export function useGlide(
  scrollerRef: RefObject<HTMLElement | null>,
  stamp: string,
  list: string,
): void {
  const before = useRef<Map<string, Place>>(new Map())
  const scrolled = useRef(0)
  const lastList = useRef(list)

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const keep = () => {
      scrolled.current = scroller.scrollTop
    }
    scroller.addEventListener('scroll', keep, { passive: true })
    return () => scroller.removeEventListener('scroll', keep)
  }, [scrollerRef])

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const was = before.current
    const wasAt = scrolled.current
    if (lastList.current !== list) {
      lastList.current = list
      scroller.scrollTop = 0
    }
    for (const node of scroller.querySelectorAll<HTMLElement>('[data-glide]')) {
      for (const animation of node.getAnimations({ subtree: true })) {
        // The chart in the card draws itself: that one is not ours.
        if (animation.id === 'glide') animation.cancel()
      }
    }
    const now = measure(scroller)
    before.current = now
    const at = scroller.scrollTop
    scrolled.current = at
    if (prefersReducedMotion()) return

    const fold = scroller.clientHeight
    const move = (
      node: Element,
      frames: Array<Keyframe>,
      options: KeyframeAnimationOptions,
    ) => node.animate(frames, { id: 'glide', easing: EASE, ...options })

    const leaving = [...was].filter(([id]) => !now.has(id))
    const wait = leaving.length > 0 ? 110 : 0
    let arriving = 0
    for (const [id, place] of now) {
      const y = place.y - at
      if (y > fold) continue
      const old = was.get(id)
      if (!old) {
        move(
          place.node,
          [
            {
              transform: `translateY(${place.big ? 0 : 34}px) scale(${place.big ? 0.9 : 1})`,
              opacity: 0,
            },
            { transform: 'none', opacity: 1 },
          ],
          {
            duration: 300,
            delay: 40 + wait + Math.min(arriving++, 12) * 22,
            fill: 'backwards',
          },
        )
        continue
      }
      const by = old.y - wasAt - y
      if (old.big !== place.big) {
        if (old.face && place.face) {
          const face = place.node.querySelector('[data-glide-face]')!
          const dx = old.x + old.face.x - (place.x + place.face.x)
          const dy = old.y - wasAt + old.face.y - (y + place.face.y)
          move(
            face,
            [
              {
                transform: `translate(${dx}px,${dy}px) scale(${old.face.width / place.face.width})`,
                transformOrigin: '0 0',
              },
              { transform: 'none', transformOrigin: '0 0' },
            ],
            { duration: 380 },
          )
        }
        if (place.big) {
          move(
            place.node,
            [
              {
                clipPath: `inset(0 0 ${Math.max(0, place.height - old.height)}px 0 round 14px)`,
              },
              { clipPath: 'inset(0 0 0 0 round 20px)' },
            ],
            { duration: 300, easing: 'cubic-bezier(.2,.9,.3,1)' },
          )
        }
        for (const words of place.node.querySelectorAll('[data-glide-words]')) {
          move(
            words,
            [
              {
                transform: `translateY(${place.big ? 26 : 16}px)`,
                opacity: 0,
              },
              { transform: 'none', opacity: 1 },
            ],
            { duration: 280, delay: 70, fill: 'backwards' },
          )
        }
        continue
      }
      if (Math.abs(by) > 0.5) {
        move(
          place.node,
          [{ transform: `translateY(${by}px)` }, { transform: 'none' }],
          {
            duration: 380,
            delay: wait * 0.6 + Math.min(6, arriving) * 12,
            fill: 'backwards',
          },
        )
      }
    }

    // A copy leaves in the place of what React has already taken away.
    leaving
      .filter(([, old]) => {
        const y = old.y - wasAt
        return y < fold && y + old.height > 0
      })
      .slice(0, LEAVING_AT_ONCE)
      .forEach(([, old], i) => {
        const ghost = old.node.cloneNode(true) as HTMLElement
        ghost.removeAttribute('data-glide')
        ghost.setAttribute('aria-hidden', 'true')
        ghost.inert = true
        Object.assign(ghost.style, {
          position: 'absolute',
          left: `${old.x}px`,
          top: `${old.y - wasAt + at}px`,
          width: `${old.width}px`,
          height: `${old.height}px`,
          margin: '0',
          pointerEvents: 'none',
        })
        scroller.append(ghost)
        move(
          ghost,
          [
            { transform: 'none', opacity: 1 },
            { transform: 'translateX(-46px)', opacity: 0 },
          ],
          {
            duration: 180,
            delay: i * 14,
            easing: 'cubic-bezier(.5,0,.9,.5)',
            fill: 'both',
          },
        ).finished.then(
          () => ghost.remove(),
          () => ghost.remove(),
        )
      })
  }, [scrollerRef, stamp, list])
}
