// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The model that answers, and how hard it thinks: a staircase with as many
 * steps as the model has levels, and the assistant's own bubble standing on
 * one of them. Click a step, drag along them, or use the arrows.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { effortMeans, effortWord, modelAside } from './effort-words'
import { Roll, play } from './switch-motion'
import type { AiEffort, AiModel } from '@pairlens/shared/ai-models'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** Lowest and highest step, and the bubble, in px. */
const SIZES = {
  sm: { low: 9, high: 74, bubble: 23, arc: 11 },
  md: { low: 12, high: 92, bubble: 30, arc: 14 },
}
/** Between two steps. */
const GAP = 4
/** The bubble climbs one step in this long. */
const CLIMB_MS = 95

/** The steps get steeper: the last level costs far more than the first. */
function rise(count: number, index: number, size: 'sm' | 'md'): number {
  const { low, high } = SIZES[size]
  if (count === 1) return high
  return low + (high - low) * Math.pow(index / (count - 1), 1.45)
}

export function ChosenModel({
  model,
  effort,
  unlisted,
  size,
  onEffort,
}: {
  model: AiModel
  effort: AiEffort | null
  /** Its provider has not said what it takes, so nothing is claimed. */
  unlisted?: boolean
  size: 'sm' | 'md'
  onEffort: (effort: AiEffort) => void
}) {
  const { t } = useTranslation()
  const aside = modelAside(model, t)
  return (
    <>
      <div className="ai-chosen-name">
        <b>{model.name}</b>
        {aside ? (
          <span className={aside.price ? 'font-mono' : undefined}>
            {aside.text}
          </span>
        ) : null}
      </div>
      {model.efforts?.length && effort ? (
        <Stairs
          levels={model.efforts}
          effort={effort}
          size={size}
          onEffort={onEffort}
        />
      ) : unlisted ? null : (
        <p className="ai-effort-means">{t('aiSwitch.effort.fixed')}</p>
      )}
    </>
  )
}

function Stairs({
  levels,
  effort,
  size,
  onEffort,
}: {
  levels: Array<AiEffort>
  effort: AiEffort
  size: 'sm' | 'md'
  onEffort: (effort: AiEffort) => void
}) {
  const { t } = useTranslation()
  const stepsRef = useRef<HTMLDivElement>(null)
  const bubbleRef = useRef<HTMLElement>(null)
  const index = levels.indexOf(effort)
  const last = useRef(index)
  const down = index < last.current
  useEffect(() => {
    last.current = index
  }, [index])

  // On a new model the bubble starts at the bottom and climbs to its step.
  // From then on it hops straight to wherever it is sent.
  const [step, setStep] = useState(() => (prefersReducedMotion() ? index : 0))
  const climbTo = useRef<number | null>(index)
  useEffect(() => {
    if (climbTo.current !== index || prefersReducedMotion()) {
      climbTo.current = null
      setStep(index)
      return
    }
    const timer = setInterval(
      () => setStep((at) => Math.min(at + 1, index)),
      CLIMB_MS,
    )
    const done = setTimeout(
      () => clearInterval(timer),
      CLIMB_MS * (index + 1.5),
    )
    return () => {
      clearInterval(timer)
      clearTimeout(done)
    }
  }, [index])

  // The steps light up one after the other, from where the effort was.
  const [lit, setLit] = useState({ upTo: -1, from: 0 })
  useEffect(() => {
    setLit((was) => ({ upTo: index, from: Math.max(0, was.upTo) }))
  }, [index])

  const stoodOn = useRef(step)
  useLayoutEffect(() => {
    const from = stoodOn.current
    stoodOn.current = step
    if (from !== step)
      hop(bubbleRef.current, stepsRef.current, {
        from,
        to: step,
        count: levels.length,
        size,
      })
  }, [step, levels.length, size])

  const stepAt = (event: PointerEvent | ReactPointerEvent): AiEffort => {
    const box = stepsRef.current!.getBoundingClientRect()
    const at = Math.floor(
      ((event.clientX - box.left) / box.width) * levels.length,
    )
    return levels[Math.max(0, Math.min(levels.length - 1, at))]
  }
  const nudge = () =>
    play(
      bubbleRef.current,
      [{ scale: '1' }, { scale: '1.15 .8' }, { scale: '1' }],
      200,
    )

  return (
    <>
      <div
        className="ai-effort"
        role="slider"
        tabIndex={0}
        aria-label={t('aiSwitch.effort.title')}
        aria-valuemin={1}
        aria-valuemax={levels.length}
        aria-valuenow={index + 1}
        aria-valuetext={effortWord(effort, t)}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          event.currentTarget.focus({ preventScroll: true })
          event.currentTarget.setPointerCapture(event.pointerId)
          const picked = stepAt(event)
          if (picked === effort) nudge()
          else onEffort(picked)
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const picked = stepAt(event)
          if (picked !== effort) onEffort(picked)
        }}
      >
        <small>{t('aiSwitch.effort.title')}</small>
        <Roll
          className="ai-effort-word"
          text={effortWord(effort, t)}
          down={down}
        />
        <div className="ai-effort-steps" ref={stepsRef} aria-hidden>
          {levels.map((level, i) => (
            <i
              key={level}
              data-on={i <= lit.upTo ? '' : undefined}
              style={{
                height: rise(levels.length, i, size),
                transitionDelay: `${Math.abs(i - lit.from) * 28}ms`,
              }}
            />
          ))}
        </div>
        <u
          ref={bubbleRef}
          className="ai-effort-bubble"
          aria-hidden
          style={{
            left: `calc((100% + ${GAP}px) * ${(step + 0.5) / levels.length} - ${
              GAP / 2 + SIZES[size].bubble / 2
            }px)`,
            bottom: rise(levels.length, step, size) + 4,
          }}
        />
      </div>
      <p className="ai-effort-means" aria-live="polite">
        <Roll
          className="block"
          text={effortMeans(effort, t)}
          down={down}
          by={26}
        />
      </p>
    </>
  )
}

/**
 * The bubble already stands on its new step; it is drawn coming from where it
 * was, mid-air included, in an arc whose length sets how long it takes.
 */
function hop(
  bubble: HTMLElement | null,
  steps: HTMLElement | null,
  {
    from,
    to,
    count,
    size,
  }: { from: number; to: number; count: number; size: 'sm' | 'md' },
): void {
  if (!bubble || !steps || prefersReducedMotion()) return
  const now = getComputedStyle(bubble).transform
  const air = now && now !== 'none' ? new DOMMatrix(now) : null
  for (const animation of bubble.getAnimations()) animation.cancel()

  const x = ((steps.offsetWidth + GAP) / count) * (from - to) + (air?.m41 ?? 0)
  const y = rise(count, to, size) - rise(count, from, size) + (air?.m42 ?? 0)
  const top = Math.min(y, 0) - SIZES[size].arc
  const far = Math.min(1, Math.abs(x) / 200)
  bubble.animate(
    [
      {
        transform: `translate(${x}px,${y}px) scale(1.18,.78)`,
        easing: 'cubic-bezier(.2,.6,.4,1)',
      },
      {
        transform: `translate(${x / 2}px,${top}px) scale(.9,1.12)`,
        offset: 0.42,
        easing: 'cubic-bezier(.6,0,.8,.5)',
      },
      {
        transform: 'scale(1.2,.74)',
        offset: 0.74,
        easing: 'ease-out',
      },
      { transform: 'scale(.95,1.07)', offset: 0.88 },
      { transform: 'none' },
    ],
    { duration: 300 + far * 110 },
  )
}
