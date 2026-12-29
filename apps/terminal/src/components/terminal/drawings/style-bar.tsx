// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Beside the drawing that is selected: its colour, its line, the one thing that
 * only this kind has, and what can be done with it. The same bar in the same
 * order for all of them.
 *
 * Where it stands is the chart's answer (`findDrawingRoom`): next to the
 * drawing, off the candles where there is room. It goes along when the chart
 * moves and is gone while somebody pulls at the drawing.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { Bell, Copy, Lock, LockOpen, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  BarMenu,
  Levels,
  LineStyles,
  Reaches,
  Swatches,
  Weights,
} from './style-menus'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import type {
  Chart,
  ChartCommand,
  DrawingObject,
  DrawingPlace,
  DrawingRoom,
  DrawingToolType,
  LineStyleType,
} from '@pairlens/fast-financial-charts/types'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { hueVars } from '@/lib/drawings/hue'
import {
  hasColor,
  hasLine,
  levelsOf,
  ownSettingOf,
  reachPatch,
  reachesTheEdge,
  toggleLevel,
} from '@/lib/drawings/style-of'
import { toolOfDrawing } from '@/lib/drawings/tools'

/** The prices of the candle under the pointer stand up there. */
const READOUT_PX = 36
/** After the chart has come to rest, a better place is looked for. */
const REST_MS = 120
/** A live price moves the scale a little all the time. That is not a move. */
const STILL_PX = 28

export type DrawingStyle = {
  color?: string
  lineWidth?: number
  lineStyle?: LineStyleType
}

export type StyleBarProps = {
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  drawing: DrawingObject
  runCommand: (command: ChartCommand) => unknown
  /** A style somebody picks is the one the next of its kind starts in. */
  onStyle: (type: DrawingToolType, style: DrawingStyle) => void
  onWrite: () => void
  /** Missing where this kind of drawing has no price that could be reached. */
  bell?: { on: boolean; onToggle: () => void }
  onTicket?: () => void
  formatPrice: (value: number) => string
}

export function StyleBar({
  chartRef,
  events,
  drawing,
  runCommand,
  onStyle,
  onWrite,
  bell,
  onTicket,
  formatPrice,
}: StyleBarProps) {
  const { t } = useTranslation()
  const { id, type } = drawing
  const barRef = usePlaceBeside(chartRef, events, drawing)
  const hue = hueVars(drawing.color) as CSSProperties
  const own = ownSettingOf(type)

  const patch = (changes: Partial<DrawingObject>) =>
    runCommand({ type: 'updateDrawing', payload: { id, patch: changes } })
  const restyle = (style: DrawingStyle) => {
    patch(style)
    onStyle(type, style)
  }

  const name = () => {
    const tool = toolOfDrawing(drawing)
    return tool ? t(tool.labelKey) : type
  }

  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label={name()}
      className="draw-bar draw-hue"
      style={hue}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {drawing.locked ? (
        <>
          <span className="draw-bar-name">{name()}</span>
          <BarButton
            isWide
            label={t('chart.drawing.bar.unlock')}
            onClick={() => patch({ locked: false })}
          >
            <LockOpen />
            {t('chart.drawing.bar.unlock')}
          </BarButton>
        </>
      ) : (
        <>
          {hasColor(type) ? (
            <BarMenu
              label={t('chart.drawing.bar.color')}
              face={<i className="draw-bar-color" />}
              layout="swatches"
              hue={hue}
            >
              {(close) => (
                <Swatches
                  color={drawing.color}
                  onPick={(color) => {
                    restyle({ color })
                    close()
                  }}
                />
              )}
            </BarMenu>
          ) : null}
          {hasLine(type) ? (
            <>
              <BarMenu
                label={t('chart.drawing.bar.weight')}
                face={<WeightSign />}
                hue={hue}
              >
                {(close) => (
                  <Weights
                    width={drawing.lineWidth}
                    onPick={(lineWidth) => {
                      restyle({ lineWidth })
                      close()
                    }}
                  />
                )}
              </BarMenu>
              <BarMenu
                label={t('chart.drawing.bar.lineStyle')}
                face={<StyleSign />}
                hue={hue}
              >
                {(close) => (
                  <LineStyles
                    style={drawing.lineStyle ?? 'solid'}
                    onPick={(lineStyle) => {
                      restyle({ lineStyle })
                      close()
                    }}
                  />
                )}
              </BarMenu>
            </>
          ) : null}

          {own ? <i aria-hidden className="draw-bar-rule" /> : null}
          {own === 'reach' ? (
            <BarMenu
              isWide
              label={t('chart.drawing.bar.extend')}
              face={t('chart.drawing.bar.extend')}
              hue={hue}
            >
              {(close) => (
                <Reaches
                  drawing={drawing}
                  onPick={(reach) => {
                    patch(reachPatch(reach))
                    close()
                  }}
                />
              )}
            </BarMenu>
          ) : null}
          {own === 'levels' && drawing.type === 'fibonacci' ? (
            <BarMenu
              isWide
              label={t('chart.drawing.bar.levels')}
              face={t('chart.drawing.bar.levels')}
              hue={hue}
            >
              {() => (
                <Levels
                  drawing={drawing}
                  formatPrice={formatPrice}
                  onLevel={(level) =>
                    patch({ levels: toggleLevel(levelsOf(drawing), level) })
                  }
                  onReach={() =>
                    patch({
                      extend: reachesTheEdge(drawing) ? 'none' : 'right',
                    })
                  }
                />
              )}
            </BarMenu>
          ) : null}
          {own === 'words' || own === 'name' ? (
            <BarButton
              isWide
              label={t(
                own === 'words'
                  ? 'chart.drawing.bar.changeWords'
                  : 'chart.drawing.bar.giveName',
              )}
              onClick={onWrite}
            >
              {t(
                own === 'words'
                  ? 'chart.drawing.bar.words'
                  : drawing.label
                    ? 'chart.drawing.bar.rename'
                    : 'chart.drawing.bar.name',
              )}
            </BarButton>
          ) : null}
          {own === 'ticket' && onTicket ? (
            <BarButton
              isWide
              label={t('chart.drawing.bar.fillTicket')}
              onClick={onTicket}
            >
              {t('chart.drawing.bar.fillTicket')}
            </BarButton>
          ) : null}

          <i aria-hidden className="draw-bar-rule" />
          {bell ? (
            <BarButton
              label={t(
                bell.on
                  ? 'chart.drawing.bar.alertOn'
                  : 'chart.drawing.bar.alertOff',
              )}
              pressed={bell.on}
              onClick={bell.onToggle}
            >
              <Bell />
            </BarButton>
          ) : null}
          <BarButton
            label={t('chart.drawing.bar.duplicate')}
            onClick={() =>
              runCommand({ type: 'duplicateDrawing', payload: { id } })
            }
          >
            <Copy />
          </BarButton>
          <BarButton
            label={t('chart.drawing.bar.lock')}
            onClick={() => patch({ locked: true })}
          >
            <Lock />
          </BarButton>
          <BarButton
            label={t('chart.drawing.bar.delete')}
            onClick={() =>
              runCommand({ type: 'removeDrawing', payload: { id } })
            }
          >
            <Trash2 />
          </BarButton>
        </>
      )}
    </div>
  )
}

function BarButton({
  label,
  isWide = false,
  pressed,
  onClick,
  children,
}: {
  label: string
  isWide?: boolean
  pressed?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="draw-bar-button"
      data-wide={isWide || undefined}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** Keeps the bar beside its drawing without a render for every frame. */
function usePlaceBeside(
  chartRef: RefObject<Chart | null>,
  events: ChartEvents,
  drawing: DrawingObject,
): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null)
  /** Where it stands, and where the drawing was when that was decided. */
  const spot = useRef<{
    x: number
    y: number
    from: { x: number; y: number }
  } | null>(null)
  const place = useRef<DrawingPlace | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { id } = drawing

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    spot.current = null
    if (ref.current) delete ref.current.dataset.shown
  }, [])

  const settle = useCallback(() => {
    const bar = ref.current
    const box = place.current?.box
    const chart = chartRef.current
    if (!bar || !box || !chart || place.current?.isHeld) return hide()
    const answer = chart.executeCommand({
      type: 'findDrawingRoom',
      payload: {
        id,
        width: bar.offsetWidth,
        height: bar.offsetHeight,
        inset: { top: READOUT_PX },
      },
    })
    const room = answer.result as DrawingRoom | null | undefined
    if (!room) return hide()
    spot.current = { x: room.x, y: room.y, from: middleOf(box) }
    bar.style.transform = `translate(${Math.round(room.x)}px, ${Math.round(room.y)}px)`
    bar.dataset.side = room.isBelow ? 'below' : 'above'
    bar.dataset.shown = ''
  }, [chartRef, hide, id])

  useEffect(() => {
    const stop = events.subscribe((event) => {
      if (event.type !== 'drawingPlaceChange') return
      place.current = event.payload?.drawingId === id ? event.payload : null
      const box = place.current?.box
      if (!box || place.current?.isHeld) return hide()
      const was = spot.current
      const bar = ref.current
      if (!was || !bar) return settle()
      const now = middleOf(box)
      const dx = now.x - was.from.x
      const dy = now.y - was.from.y
      bar.style.transform = `translate(${Math.round(was.x + dx)}px, ${Math.round(was.y + dy)}px)`
      if (timer.current) clearTimeout(timer.current)
      if (Math.hypot(dx, dy) > STILL_PX) {
        timer.current = setTimeout(settle, REST_MS)
      }
    })
    return () => {
      stop()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [events, hide, id, settle])

  // Selected, or another kind now: the bar is as wide as what is on it.
  useLayoutEffect(() => {
    const answer = chartRef.current?.executeCommand({
      type: 'getDrawingPlace',
      payload: { id },
    })
    place.current = (answer?.result as DrawingPlace | null | undefined) ?? null
    settle()
  }, [chartRef, id, settle, drawing.type, drawing.locked, drawing.label])

  return ref
}

const middleOf = (box: NonNullable<DrawingPlace['box']>) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
})

const WeightSign = () => (
  <svg aria-hidden width="20" height="18" stroke="currentColor">
    <path d="M3 3.5h14" strokeWidth="1.2" />
    <path d="M3 8.5h14" strokeWidth="2.2" />
    <path d="M3 14.5h14" strokeWidth="3.8" />
  </svg>
)

const StyleSign = () => (
  <svg
    aria-hidden
    width="20"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
  >
    <path d="M3 4h14" />
    <path d="M3 9h14" strokeDasharray="3.5 4" />
    <path d="M3 14h14" strokeDasharray=".1 4.6" />
  </svg>
)
