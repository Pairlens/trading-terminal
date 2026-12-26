// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An idea as a line of prices: hatched where it is wrong, solid where it is
 * on, and the live price between them.
 */
import { useTranslation } from 'react-i18next'
import { parseMarketRef } from '@pairlens/shared/market-ref'

import type { Idea } from '@/lib/assistant-memory/memory'
import { useLivePairPrice } from '@/hooks/use-live-pair-price'
import { ideaRuler } from '@/lib/assistant-memory/idea-draft'
import { ideaLabels } from '@/lib/assistant-memory/idea-words'
import { formatChartPrice } from '@/lib/format-price'
import { plainNumber } from '@/lib/workflows/step-text'

type RulerProps = {
  idea: Idea
  /** Without the two prices under it, where they are written above already. */
  bare?: boolean
}

/** The only part that hears every tick, and only while it can be seen. */
export function IdeaRuler({
  live = true,
  ...props
}: RulerProps & { live?: boolean }) {
  return live ? <LiveRuler {...props} /> : <Ruler {...props} now={null} />
}

function LiveRuler(props: RulerProps) {
  const ref = parseMarketRef(props.idea.ref)
  const { price } = useLivePairPrice(ref?.id ?? '', ref?.market ?? '')
  return <Ruler {...props} now={price} />
}

function Ruler({ idea, bare, now }: RulerProps & { now: number | null }) {
  const { t } = useTranslation()
  const { parts, at } = ideaRuler(idea, now)
  const labels = ideaLabels(t, idea)
  return (
    <div className="idea-ruler">
      <div
        className="idea-ruler-line"
        role="img"
        aria-label={
          now === null
            ? undefined
            : t('assistantMemory.idea.now', { price: plainNumber(now) })
        }
        aria-hidden={now === null || undefined}
      >
        {parts.map(({ kind, width }) => (
          <i key={kind} data-part={kind} style={{ width: `${width}%` }} />
        ))}
        {at.now === null ? null : <span style={{ left: `${at.now}%` }} />}
      </div>
      {bare ? null : (
        <div className="idea-ruler-prices">
          <span style={{ left: `${at.wrong}%` }}>
            <b>{formatChartPrice(idea.wrongAt)}</b>
            {labels.wrong}
          </span>
          {idea.startsAt && at.start !== null ? (
            <span style={{ left: `${at.start}%` }}>
              <b>{formatChartPrice(idea.startsAt.price)}</b>
              {labels.start}
            </span>
          ) : null}
        </div>
      )}
    </div>
  )
}
