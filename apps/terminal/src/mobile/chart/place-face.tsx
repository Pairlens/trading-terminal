// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the sheet says while a tool is in hand: the price the cross stands on,
 * which point it is going to be, and the button that sets it.
 */
import { Pin, PinOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { priceEms } from '../lib/price-width'
import { BigButton } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import { showsClock } from './chart-inspect'
import type { TFunction } from 'i18next'
import type { DrawingPlacing } from '@pairlens/fast-financial-charts/types'
import type { Placing } from './use-placing'

import type { DrawingTool } from '@/lib/drawings/tools'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { BY_HAND, OPEN_ENDED } from '@/lib/drawings/tools'
import { shortMoment } from '@/lib/format-time'
import { haptic } from '@/lib/haptics'

const PART_KEY: Record<NonNullable<DrawingPlacing['caught']>, string> = {
  open: 'mobile.drawing.at.open',
  high: 'mobile.drawing.at.high',
  low: 'mobile.drawing.at.low',
  close: 'mobile.drawing.at.close',
}

/** Two points make a line, and from then on it can end. */
const ENOUGH = 2

const stepOf = (t: TFunction, tool: DrawingTool, placed: number): string => {
  const name = t(tool.labelKey)
  if (tool.points === OPEN_ENDED) {
    return t('mobile.drawing.openStep', { tool: name, current: placed + 1 })
  }
  if (tool.points === 1) return name
  return t('mobile.drawing.toolStep', {
    tool: name,
    current: placed + 1,
    total: tool.points,
  })
}

export function PlaceFace({
  tool,
  placing,
  keeps,
  hasDrawn,
  formatPrice,
  onLeave,
}: {
  tool: DrawingTool
  placing: Placing
  /** It stays in hand after a drawing. */
  keeps: boolean
  /** Something was drawn since it was taken. */
  hasDrawn: boolean
  formatPrice: (value: number) => string
  onLeave: () => void
}) {
  const { t, i18n } = useTranslation()
  const { chartTimeframe } = useChartConfig()
  const { setDrawingToolMode } = useChartActions()
  const { next, isFresh, isStill } = placing
  const isByHand = tool.points === BY_HAND
  const placed = next?.placed ?? 0
  const price = next ? formatPrice(next.price) : '--'

  const where = () => {
    if (isByHand) return t('mobile.drawing.byHand')
    if (isFresh && placed === 0) return t('mobile.drawing.dragHint')
    if (!next) return ''
    const when = showsClock(chartTimeframe)
      ? shortMoment(next.ts, i18n.language)
      : new Intl.DateTimeFormat(i18n.language, {
          day: 'numeric',
          month: 'short',
        }).format(next.ts)
    return next.caught ? t(PART_KEY[next.caught], { when }) : when
  }

  const leaveKey = hasDrawn ? 'mobile.drawing.done' : 'mobile.drawing.cancel'

  return (
    <div className="pl-desk-face">
      <p className="grid gap-1.5">
        {isByHand ? (
          <b className="truncate font-display text-[40px] leading-[1.1] font-bold tracking-[-0.055em]">
            {t(tool.labelKey)}
          </b>
        ) : (
          <b
            className="font-display leading-none font-semibold tracking-[-0.06em] tabular-nums"
            style={{
              fontSize: `min(52px, 6.6svh, calc((100vw - 32px) / ${priceEms(price)}))`,
            }}
          >
            {price}
          </b>
        )}
        <span className="min-h-[1.4em] text-[13.5px] leading-[1.4] text-muted-foreground">
          {where()}
        </span>
      </p>

      <div className="flex min-h-10 items-center gap-2.5">
        {isByHand ? null : (
          <>
            {tool.points > 1 ? (
              <span aria-hidden className="pl-draw-dots">
                {Array.from({ length: tool.points }, (_, index) => (
                  <i
                    data-state={
                      index < placed
                        ? 'done'
                        : index === placed
                          ? 'next'
                          : undefined
                    }
                    key={index}
                  />
                ))}
              </span>
            ) : null}
            <span className="min-w-0 text-[15px] leading-tight font-medium text-balance">
              {stepOf(t, tool, placed)}
            </span>
          </>
        )}
        <button
          aria-label={t(
            keeps ? 'chart.drawing.keepOn' : 'chart.drawing.keepOff',
          )}
          aria-pressed={keeps}
          className="pl-draw-keep pl-press"
          onClick={() => {
            haptic('selection')
            setDrawingToolMode(keeps ? 'single-use' : 'sticky')
          }}
          type="button"
          {...PRESS}
        >
          {keeps ? <Pin /> : <PinOff />}
          {t('mobile.drawing.keep')}
        </button>
      </div>

      {isByHand ? (
        <BigButton onClick={onLeave}>{t(leaveKey)}</BigButton>
      ) : (
        <div className="flex gap-2">
          {placed > 0 ? (
            <BigButton className="w-auto" onClick={placing.takeBack}>
              {t('mobile.drawing.back')}
            </BigButton>
          ) : (
            <BigButton className="w-auto" onClick={onLeave}>
              {t(leaveKey)}
            </BigButton>
          )}
          {tool.points === OPEN_ENDED && placed >= ENOUGH ? (
            <BigButton
              className="w-auto"
              onClick={() => {
                haptic('success')
                placing.finish()
              }}
            >
              {t('mobile.drawing.finish')}
            </BigButton>
          ) : null}
          <BigButton
            className="min-w-0 flex-1 bg-(--draw) text-(--draw-ink)"
            // A second point on top of the first is no line.
            disabled={isStill || !next}
            onClick={() => {
              haptic('impact')
              placing.set()
            }}
          >
            {t(
              tool.points > 1 && placed === tool.points - 1
                ? 'mobile.drawing.setLast'
                : 'mobile.drawing.setPoint',
            )}
          </BigButton>
        </div>
      )}
    </div>
  )
}
