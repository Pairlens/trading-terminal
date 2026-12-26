// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The last thirty days of a question: one line per leading answer.
 *
 * The one that leads is drawn in the class colour and the rest stay back, so
 * the card says who is ahead before anyone reads a number. Pointing at an
 * answer brings its line forward instead.
 *
 * It asks for its history only while it is on screen, and shares the cache
 * with every other line on the terminal.
 */
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { MONTH_WINDOW, useSparklines } from '@/hooks/use-sparkline'
import { oddsLines } from '@/lib/predictions/odds-lines'
import { buildSparkline, skeletonValues } from '@/lib/sparkline-path'

const VIEW_W = 1000
const VIEW_H = 100

/** Fetched just before it scrolls into view. */
const PREFETCH_MARGIN = '120px'

export type OddsAnswer = { pairKey: string; price: number | null }

function useOnScreen(): [(node: Element | null) => void, boolean] {
  const [onScreen, setOnScreen] = useState(false)
  const observer = useRef<IntersectionObserver | null>(null)
  const ref = useCallback((node: Element | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!node) return
    observer.current = new IntersectionObserver(
      (entries) => setOnScreen(entries.some((entry) => entry.isIntersecting)),
      { rootMargin: PREFETCH_MARGIN },
    )
    observer.current.observe(node)
  }, [])
  return [ref, onScreen]
}

export const OddsChart = memo(function OddsChart({
  market,
  answers,
  front,
  className,
}: {
  market: string
  answers: Array<OddsAnswer>
  /** Which answer's line is in front. */
  front: number
  className?: string
}) {
  const { t } = useTranslation()
  const [ref, onScreen] = useOnScreen()
  const histories = useSparklines(
    market,
    answers.map((answer) => answer.pairKey),
    onScreen,
    MONTH_WINDOW,
  )

  const lines = useMemo(
    () =>
      oddsLines(
        answers.map((answer, index) => ({
          closes: histories[index].values,
          now: answer.price,
        })),
        MONTH_WINDOW.limit,
        VIEW_W,
        VIEW_H,
      ),
    [answers, histories],
  )
  const loading = histories.every((history) => history.state === 'loading')
  const drawn = lines.some(Boolean)
  const ghost = useMemo(
    () =>
      loading && answers.length > 0
        ? buildSparkline(
            skeletonValues(answers[0].pairKey),
            VIEW_W,
            VIEW_H,
            VIEW_H * 0.2,
          )
        : null,
    [loading, answers],
  )

  return (
    <div className={cn('relative min-h-9', className)} ref={ref}>
      <svg
        className={cn(
          'absolute inset-0 size-full overflow-visible',
          drawn && 'odds-lines',
        )}
        fill="none"
        preserveAspectRatio="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        {...(drawn
          ? { role: 'img', 'aria-label': t('eventBoard.monthLines') }
          : { 'aria-hidden': true })}
      >
        {drawn ? (
          // The line in front is painted last.
          lines
            .map((line, index) => ({ line, index }))
            .sort(
              (a, b) => Number(a.index === front) - Number(b.index === front),
            )
            .map(({ line, index }) =>
              line ? (
                <path
                  className="transition-[stroke] duration-150"
                  d={line.path}
                  key={answers[index].pairKey}
                  stroke={
                    index === front ? 'var(--field-cyan)' : 'var(--answer-rest)'
                  }
                  vectorEffect="non-scaling-stroke"
                />
              ) : null,
            )
        ) : (
          <path
            d={ghost ? ghost.line : `M0 ${VIEW_H / 2}H${VIEW_W}`}
            stroke="var(--raised)"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    </div>
  )
})
