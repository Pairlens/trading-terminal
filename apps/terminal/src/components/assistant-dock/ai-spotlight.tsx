// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Makes a piece of the terminal something the assistant can point at.
 *
 *   <div data-lit-panel>
 *     <ChartPane />
 *     <AiSpotlight id="pane:chart" label={t('panes.chart')}
 *                  description="The candlestick chart." />
 *   </div>
 *
 * Two jobs in one component, which is what keeps the call sites to a
 * single line. Mounted, it PUBLISHES the target, so the model is only
 * ever offered somewhere that is actually on screen. Lit, it hands the
 * elements around it to `lightUp`, which does the rest.
 *
 * It finds them by attribute:
 *
 *   data-lit-host    the surface the colour goes under (a board column, a
 *                    page's card). Must be positioned and `isolate`.
 *   data-lit-panel   the panel itself. Without one the whole host is meant.
 *   data-lit-head    the panel's title row, whose words turn to ink.
 *
 * On a workspace a panel's content and the card it lies on are not inside one
 * another, so its frame names them:
 *
 *   data-lit-card    the id of the card.
 *   data-lit-body    the id of the content.
 *
 * It draws nothing itself and does not render again when lit, which
 * matters more than it looks: these sit inside panes that repaint on
 * every tick.
 */
import { useEffect, useId, useRef } from 'react'

import type { SpotlightTarget } from '@/stores/ai-spotlight-store'
import type { LitTarget, Point } from '@/lib/motion/light-up'
import { flyDrop, lightUp, middleOf } from '@/lib/motion/light-up'
import {
  SPOTLIGHT_DURATION_MS,
  useAiSpotlightStore,
} from '@/stores/ai-spotlight-store'
import { stepAsideFor } from '@/lib/assistant-core/step-aside'

export type AiSpotlightProps = Omit<SpotlightTarget, 'reveal'>

export function AiSpotlight({ id, label, description }: AiSpotlightProps) {
  // Per-instance registration key. Two panes of the same type share one
  // model-facing id on purpose, so the store cannot key on that without
  // one pane's unmount withdrawing the other's entry.
  const registrationKey = useId()
  const registerTarget = useAiSpotlightStore((state) => state.registerTarget)
  const anchor = useRef<HTMLSpanElement>(null)

  useEffect(
    () => registerTarget(registrationKey, { id, label, description }),
    [registerTarget, registrationKey, id, label, description],
  )

  useEffect(() => {
    let stop: (() => void) | null = null
    const answer = () => {
      const request = useAiSpotlightStore.getState().request
      if (request?.targetId !== id) return
      const target = targetAround(anchor.current)
      if (!target) return
      stop?.()
      stop = show(target, request.from, request.expiresAt)
    }
    // It may have been asked for before this page or tab was on screen.
    answer()
    const unsubscribe = useAiSpotlightStore.subscribe((state, before) => {
      if (state.request !== before.request) {
        // Something else is being pointed at now. One at a time.
        if (state.request && state.request.targetId !== id) stop?.()
        answer()
      }
    })
    return () => {
      unsubscribe()
      stop?.()
    }
  }, [id])

  return <span ref={anchor} hidden />
}

function targetAround(anchor: HTMLElement | null): LitTarget | null {
  const host = anchor?.closest<HTMLElement>('[data-lit-host]')
  if (!anchor || !host) return null
  const panel = anchor.closest<HTMLElement>('[data-lit-panel]')
  if (!panel || !host.contains(panel)) return { host }
  const named = (id: string | undefined) =>
    id ? document.getElementById(id) : null
  const body = named(panel.dataset.litBody)
  return {
    host,
    panel,
    head:
      panel.querySelector<HTMLElement>('[data-lit-head]') ??
      body?.querySelector<HTMLElement>('[data-lit-head]'),
    card: named(panel.dataset.litCard),
    body,
  }
}

/** The drop, and then the light. Returns what stops either. */
function show(
  target: LitTarget,
  from: Point | null,
  expiresAt: number,
): () => void {
  let stop = () => {}
  const light = (at: Point | null) => {
    if (target.panel) stepAsideFor(target.panel)
    const left = expiresAt - Date.now()
    if (left > 400) {
      stop = lightUp(target, {
        at,
        lifeMs: Math.min(left, SPOTLIGHT_DURATION_MS),
      })
    }
  }
  if (!from) {
    light(target.panel ? null : pageStart())
    return () => stop()
  }
  const to = target.panel
    ? landingOn(target.head ?? target.panel)
    : (pageStart() ?? landingOn(target.host))
  stop = flyDrop(from, to, () => light(to))
  return () => stop()
}

/** A page opens from its own mark on the rail. */
function pageStart(): Point | null {
  const mark = document.querySelector('[data-rail-item][aria-current="page"]')
  return mark ? middleOf(mark) : null
}

/** A spot on the title row that the assistant's own window leaves free. */
function landingOn(element: HTMLElement): Point {
  const box = element.getBoundingClientRect()
  const to = {
    x: box.left + Math.min(box.width / 2, 300),
    y: box.top + Math.min(box.height / 2, 24),
  }
  const over = document
    .querySelector('.assistant-window')
    ?.getBoundingClientRect()
  if (
    over &&
    to.x > over.left &&
    to.x < over.right &&
    to.y > over.top &&
    to.y < over.bottom &&
    over.right + 60 < box.right
  ) {
    to.x = over.right + 40
  }
  return to
}
