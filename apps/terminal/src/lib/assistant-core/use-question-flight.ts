// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Opening the list of conversations and picking one from it, as one movement:
 * the question on screen becomes its row, and the picked row becomes the
 * question. Everything here is a flourish over a plain swap. If the question
 * is scrolled away, too long to be a title, or the person asked for less
 * motion, the swap is all there is.
 */
import { useLayoutEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'

import { boxIn, flyQuestion } from '@/lib/motion/question-flight'

const HEADER = 46

/** The first question of the thread on screen, when it can be seen whole. */
function questionIn(frame: HTMLElement): HTMLElement | null {
  const said = frame.querySelector<HTMLElement>('.assistant-said')
  if (!said || said.dataset['length'] || said.hasAttribute('data-waiting'))
    return null
  const box = boxIn(frame, said)
  return box.top >= HEADER && box.top + box.height <= frame.offsetHeight
    ? said
    : null
}

const nameOf = (row: Element) => row.querySelector('b')?.textContent ?? ''

export function useQuestionFlight(
  windowRef: React.RefObject<HTMLElement | null>,
  listing: boolean,
) {
  const reduceMotion = useReducedMotion() ?? false
  const picked = useRef<{ box: ReturnType<typeof boxIn>; name: string } | null>(
    null,
  )

  /** Call with the row that was picked, before the list closes. */
  const pick = (id: string | null) => {
    const frame = windowRef.current
    const row = id
      ? frame?.querySelector(`[data-conversation="${CSS.escape(id)}"]`)
      : null
    picked.current =
      frame && row && !reduceMotion
        ? { box: boxIn(frame, row), name: nameOf(row) }
        : null
  }

  const mounted = useRef(false)
  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    const frame = windowRef.current
    if (!frame || reduceMotion) return
    const said = questionIn(frame)
    if (!said) return

    if (listing) {
      const row = frame.querySelector<HTMLElement>(
        '.conversation[data-active] .conversation-row',
      )
      if (!row) return
      const to = boxIn(frame, row)
      if (to.top + to.height > frame.offsetHeight) return
      row.style.visibility = 'hidden'
      flyQuestion(frame, {
        from: boxIn(frame, said),
        to,
        into: 'row',
        question: said.textContent ?? '',
        name: nameOf(row),
        onLanded: () => {
          row.style.visibility = ''
        },
      })
      return
    }

    const from = picked.current
    picked.current = null
    if (!from) return
    said.style.visibility = 'hidden'
    flyQuestion(frame, {
      from: from.box,
      to: boxIn(frame, said),
      into: 'block',
      question: said.textContent ?? '',
      name: from.name,
      onLanded: () => {
        said.style.visibility = ''
      },
    })
    // Only opening and closing the list flies anything.
  }, [listing])

  return pick
}
