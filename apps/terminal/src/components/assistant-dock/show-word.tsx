// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The word in an answer that names a place on screen. The first time it
 * appears it lets go of the drop that lights that place up, and pressing it
 * shows the place again.
 *
 * The model writes it as a link to `#show/<target id>` (the highlight tool
 * tells it how). When that place is not on screen any more it is only a word.
 */
import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { ReactNode } from 'react'
import { middleOf } from '@/lib/motion/light-up'
import { useAiSpotlightStore } from '@/stores/ai-spotlight-store'

const SHOW_LINK = '#show/'

/** The target a link in an answer points at, if it is that kind of link. */
export function shownBy(href: string | undefined): string | null {
  if (!href?.startsWith(SHOW_LINK)) return null
  try {
    return decodeURIComponent(href.slice(SHOW_LINK.length)) || null
  } catch {
    return null
  }
}

/** Long enough for the sentence to settle before something leaves it. */
const SETTLE_MS = 420

export function ShowWord({
  target,
  children,
}: {
  target: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const word = useRef<HTMLButtonElement>(null)
  const known = useAiSpotlightStore((state) =>
    Object.values(state.targets).some((entry) => entry.id === target),
  )
  const lit = useAiSpotlightStore((state) => state.request?.targetId === target)
  const waiting = useAiSpotlightStore((state) => state.waiting === target)

  const show = useCallback(() => {
    useAiSpotlightStore.getState().highlight(target, {
      from: word.current ? middleOf(word.current) : null,
    })
  }, [target])

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(show, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [waiting, show])

  if (!known) return <strong className="font-semibold">{children}</strong>
  return (
    <button
      ref={word}
      type="button"
      className="lit-word"
      data-out={lit ? '' : undefined}
      title={t('assistant.spotlight.again')}
      onClick={show}
    >
      {children}
    </button>
  )
}
