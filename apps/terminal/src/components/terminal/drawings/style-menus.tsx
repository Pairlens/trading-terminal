// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What hangs from the bar beside a drawing: colours, lines and levels. */
import { useRef } from 'react'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Popover } from '@base-ui/react/popover'
import { ToolGlyph } from './tool-glyph'
import type { CSSProperties, ReactNode } from 'react'
import type {
  DrawingObject,
  LineStyleType,
} from '@pairlens/fast-financial-charts/types'

import type { Reach } from '@/lib/drawings/style-of'
import { DRAWING_HUES } from '@/lib/drawing-look'
import { hueVars } from '@/lib/drawings/hue'
import { DEFAULT_LEVELS } from '@/lib/drawings/levels'
import { levelsOf, priceOfLevel, reachOf } from '@/lib/drawings/style-of'

export function BarMenu({
  label,
  face,
  isWide = false,
  layout = 'rows',
  hue,
  children,
}: {
  label: string
  /** What the button shows. */
  face: ReactNode
  isWide?: boolean
  layout?: 'rows' | 'swatches'
  hue: CSSProperties
  /** Told how to close it: a choice of one is done with one press. */
  children: (close: () => void) => ReactNode
}) {
  const actions = useRef<Popover.Root.Actions | null>(null)
  return (
    <Popover.Root actionsRef={actions}>
      <Popover.Trigger
        className="draw-bar-button"
        data-wide={isWide || undefined}
        aria-label={label}
        title={isWide ? undefined : label}
      >
        {face}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="start"
          alignOffset={-6}
          sideOffset={9}
          collisionPadding={8}
          className="isolate z-50 outline-none"
        >
          <Popover.Popup
            className="draw-menu draw-hue"
            data-layout={layout}
            style={hue}
            // The pane takes the focus on every press on the chart.
            onPointerDown={(event) => event.stopPropagation()}
          >
            {children(() => actions.current?.close())}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** A line as it would be, as wide as the button has room. */
export function LineSample({
  width = 2,
  style = 'solid',
  length = 24,
}: {
  width?: number
  style?: LineStyleType
  length?: number
}) {
  const dash =
    style === 'dashed' ? '4.5 5' : style === 'dotted' ? `.1 ${width + 3}` : ''
  return (
    <svg aria-hidden width={length} height="16">
      <path
        d={`M${3 + width / 2} 8H${length - 3}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={dash || undefined}
      />
    </svg>
  )
}

export function Swatches({
  color,
  onPick,
}: {
  color: string
  onPick: (color: string) => void
}) {
  const { t } = useTranslation()
  return DRAWING_HUES.map((hue, index) => (
    <button
      key={hue}
      type="button"
      className="draw-swatch"
      aria-label={t('chart.drawing.bar.useColor', { number: index + 1 })}
      aria-pressed={hue === color.toLowerCase()}
      style={hueVars(hue) as CSSProperties}
      onClick={() => onPick(hue)}
    >
      <i />
    </button>
  ))
}

export const LINE_WIDTHS = [1, 2, 3, 4]
export const LINE_STYLES: ReadonlyArray<LineStyleType> = [
  'solid',
  'dashed',
  'dotted',
]

function Row({
  on,
  label,
  onPick,
  children,
}: {
  on: boolean
  label?: string
  onPick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="draw-menu-row"
      aria-label={label}
      aria-pressed={on}
      onClick={onPick}
    >
      {children}
    </button>
  )
}

export function Weights({
  width,
  onPick,
}: {
  width: number
  onPick: (width: number) => void
}) {
  return LINE_WIDTHS.map((one) => (
    <Row
      key={one}
      on={one === width}
      label={`${one} px`}
      onPick={() => onPick(one)}
    >
      <LineSample width={one} length={60} />
    </Row>
  ))
}

export function LineStyles({
  style,
  onPick,
}: {
  style: LineStyleType
  onPick: (style: LineStyleType) => void
}) {
  const { t } = useTranslation()
  return LINE_STYLES.map((one) => (
    <Row key={one} on={one === style} onPick={() => onPick(one)}>
      <LineSample style={one} length={44} />
      <span>{t(`chart.drawing.bar.${one}`)}</span>
    </Row>
  ))
}

export const REACHES: ReadonlyArray<[Reach, string]> = [
  ['none', 'line'],
  ['right', 'ray'],
  ['both', 'xline'],
]

export function Reaches({
  drawing,
  onPick,
}: {
  drawing: DrawingObject
  onPick: (reach: Reach) => void
}) {
  const { t } = useTranslation()
  const now = reachOf(drawing)
  return REACHES.map(([reach, tool]) => (
    <Row key={reach} on={reach === now} onPick={() => onPick(reach)}>
      <ToolGlyph name={tool} />
      <span>{t(`chart.drawing.bar.reach.${reach}`)}</span>
    </Row>
  ))
}

export function Levels({
  drawing,
  formatPrice,
  onLevel,
  onReach,
}: {
  drawing: Extract<DrawingObject, { type: 'fibonacci' }>
  formatPrice: (value: number) => string
  onLevel: (level: number) => void
  onReach: () => void
}) {
  const { t } = useTranslation()
  const shown = levelsOf(drawing)
  // One of its own, from the assistant or an older version, can be taken off.
  const all = [...new Set([...DEFAULT_LEVELS, ...shown])].sort((a, b) => a - b)
  const goesOn = drawing.extend === 'right' || drawing.extend === 'both'
  return (
    <>
      {all.map((level) => (
        <Level
          key={level}
          on={shown.includes(level)}
          onPick={() => onLevel(level)}
        >
          <b>{level}</b>
          <em>{formatPrice(priceOfLevel(drawing, level))}</em>
        </Level>
      ))}
      <Level on={goesOn} onPick={onReach}>
        <span>{t('chart.drawing.bar.toTheEdge')}</span>
      </Level>
    </>
  )
}

function Level({
  on,
  onPick,
  children,
}: {
  on: boolean
  onPick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="draw-menu-level"
      aria-pressed={on}
      onClick={onPick}
    >
      <i>{on ? <Check strokeWidth={3} /> : null}</i>
      {children}
    </button>
  )
}
