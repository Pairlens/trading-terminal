// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The drawing that is selected, in the sheet: its colour and its line, the one
 * thing only this kind has, and what can be done with it. The bar beside a
 * drawing on the computer has the same, in the same order.
 */
import { useState } from 'react'
import {
  Bell,
  Check,
  Copy,
  Lock,
  LockOpen,
  MoveHorizontal,
  Pencil,
  Rows3,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { BigButton, IconButton } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import { FitWord } from './fit-word'
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import type {
  ChartCommand,
  DrawingObject,
  DrawingToolType,
} from '@pairlens/fast-financial-charts/types'

import type { DrawingStyle } from '@/components/terminal/drawings/style-bar'
import type { LineBell } from '@/components/terminal/drawings/use-line-bell'
import {
  LINE_STYLES,
  LINE_WIDTHS,
  LineSample,
  REACHES,
  Swatches,
} from '@/components/terminal/drawings/style-menus'
import { ToolGlyph } from '@/components/terminal/drawings/tool-glyph'
import { DEFAULT_LEVELS } from '@/lib/drawings/levels'
import {
  hasColor,
  hasLine,
  levelsOf,
  ownSettingOf,
  reachOf,
  reachPatch,
  reachesTheEdge,
  toggleLevel,
} from '@/lib/drawings/style-of'
import { toolOfDrawing } from '@/lib/drawings/tools'
import { nameOf, whatOf } from '@/lib/drawings/words'
import { formatMove } from '@/lib/format-move'
import { haptic } from '@/lib/haptics'

type StyleFaceProps = {
  drawing: DrawingObject
  formatPrice: (value: number) => string
  runCommand: (command: ChartCommand) => unknown
  /** The one the next of its kind starts in. */
  onStyle: (type: DrawingToolType, style: DrawingStyle) => void
  onWrite: () => void
  /** Missing where there is no price that could be reached. */
  bell: LineBell | undefined
  onDone: () => void
}

export function StyleFace({
  drawing,
  formatPrice,
  runCommand,
  onStyle,
  onWrite,
  bell,
  onDone,
}: StyleFaceProps) {
  const { t, i18n } = useTranslation()
  const { id, type } = drawing
  const tool = toolOfDrawing(drawing)
  const own = ownSettingOf(type)
  /** Its levels, or how far it goes, instead of its colour and its line. */
  const [isOwnOpen, setIsOwnOpen] = useState(false)

  const patch = (changes: Partial<DrawingObject>) =>
    runCommand({ type: 'updateDrawing', payload: { id, patch: changes } })
  const restyle = (style: DrawingStyle) => {
    haptic('selection')
    patch(style)
    onStyle(type, style)
  }

  const settings = () => {
    if (drawing.type === 'long-position' || drawing.type === 'short-position') {
      return <Plan drawing={drawing} formatPrice={formatPrice} />
    }
    if (isOwnOpen && own === 'reach') {
      return (
        <div className="pl-draw-picks">
          {REACHES.map(([reach, glyph]) => (
            <Pick
              key={reach}
              label={t(`chart.drawing.bar.reach.${reach}`)}
              on={reach === reachOf(drawing)}
              onPick={() => patch(reachPatch(reach))}
            >
              <ToolGlyph name={glyph} size={24} />
            </Pick>
          ))}
        </div>
      )
    }
    if (isOwnOpen && drawing.type === 'fibonacci') {
      const shown = levelsOf(drawing)
      const all = [...new Set([...DEFAULT_LEVELS, ...shown])].sort(
        (a, b) => a - b,
      )
      const goesOn = reachesTheEdge(drawing)
      return (
        <div className="pl-draw-levels">
          {all.map((level) => (
            <Pick
              key={level}
              on={shown.includes(level)}
              onPick={() => patch({ levels: toggleLevel(shown, level) })}
            >
              {level}
            </Pick>
          ))}
          <Pick
            on={goesOn}
            onPick={() => patch({ extend: goesOn ? 'none' : 'right' })}
          >
            {t('chart.drawing.bar.toTheEdge')}
          </Pick>
        </div>
      )
    }
    return (
      <>
        {hasColor(type) ? (
          <div className="pl-draw-hues">
            <Swatches
              color={drawing.color}
              onPick={(color) => restyle({ color })}
            />
          </div>
        ) : null}
        {hasLine(type) ? (
          <div className="grid grid-cols-2 gap-[7px]">
            <div className="pl-draw-picks">
              {LINE_WIDTHS.map((lineWidth) => (
                <Pick
                  key={lineWidth}
                  label={`${lineWidth} px`}
                  on={lineWidth === drawing.lineWidth}
                  onPick={() => restyle({ lineWidth })}
                >
                  <LineSample length={28} width={lineWidth} />
                </Pick>
              ))}
            </div>
            <div className="pl-draw-picks">
              {LINE_STYLES.map((lineStyle) => (
                <Pick
                  key={lineStyle}
                  label={t(`chart.drawing.bar.${lineStyle}`)}
                  on={lineStyle === (drawing.lineStyle ?? 'solid')}
                  onPick={() => restyle({ lineStyle })}
                >
                  <LineSample length={36} style={lineStyle} />
                </Pick>
              ))}
            </div>
          </div>
        ) : null}
      </>
    )
  }

  return (
    <div className="pl-desk-face">
      <header className="flex items-center gap-3">
        <i className="pl-draw-badge">
          {tool ? <ToolGlyph name={tool.key} size={24} /> : null}
        </i>
        <span className="grid min-w-0 flex-1 gap-1">
          <b className="truncate font-display text-xl leading-tight font-semibold tracking-[-0.035em]">
            {nameOf(drawing, t)}
          </b>
          <span className="truncate font-mono text-[12.5px] leading-tight text-muted-foreground">
            {whatOf(drawing, t, {
              price: formatPrice,
              language: i18n.language,
            })}
          </span>
        </span>
        <IconButton
          icon={Check}
          label={t('mobile.drawing.done')}
          onClick={onDone}
        />
      </header>

      {drawing.locked ? (
        <BigButton onClick={() => patch({ locked: false })}>
          <LockOpen className="size-5" />
          {t('chart.drawing.bar.unlock')}
        </BigButton>
      ) : (
        <>
          <div className="grid gap-2.5">{settings()}</div>
          <div className="pl-draw-acts">
            {own === 'words' || own === 'name' ? (
              <Act
                icon={Pencil}
                label={t(
                  own === 'words'
                    ? 'chart.drawing.bar.words'
                    : drawing.label
                      ? 'chart.drawing.bar.rename'
                      : 'chart.drawing.bar.name',
                )}
                onPress={onWrite}
              />
            ) : own === 'reach' || own === 'levels' ? (
              <Act
                icon={own === 'reach' ? MoveHorizontal : Rows3}
                label={t(
                  own === 'reach'
                    ? 'chart.drawing.bar.extend'
                    : 'chart.drawing.bar.levels',
                )}
                on={isOwnOpen}
                onPress={() => setIsOwnOpen(!isOwnOpen)}
              />
            ) : null}
            {bell ? (
              <Act
                icon={Bell}
                label={t('mobile.drawing.alert')}
                on={bell.on}
                onPress={() => {
                  haptic('impact')
                  bell.onToggle()
                }}
              />
            ) : null}
            <Act
              icon={Copy}
              label={t('mobile.drawing.copy')}
              onPress={() =>
                runCommand({ type: 'duplicateDrawing', payload: { id } })
              }
            />
            <Act
              icon={Lock}
              label={t('chart.drawing.bar.lock')}
              onPress={() => patch({ locked: true })}
            />
            <Act
              icon={Trash2}
              label={t('chart.drawing.bar.delete')}
              onPress={() => {
                haptic('impact')
                runCommand({ type: 'removeDrawing', payload: { id } })
              }}
            />
          </div>
        </>
      )}
    </div>
  )
}

function Pick({
  label,
  on,
  onPick,
  children,
}: {
  /** Where the picture alone would say nothing to a screen reader. */
  label?: string
  on: boolean
  onPick: () => void
  children: ReactNode
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={on}
      className="pl-press"
      onClick={onPick}
      type="button"
      {...PRESS}
    >
      {children}
    </button>
  )
}

function Act({
  icon: Icon,
  label,
  on,
  onPress,
}: {
  icon: LucideIcon
  label: string
  /** Undefined on a button that is not a switch. */
  on?: boolean
  onPress: () => void
}) {
  return (
    <button
      aria-pressed={on}
      className="pl-press"
      onClick={onPress}
      type="button"
      {...PRESS}
    >
      <Icon />
      <FitWord>{label}</FitWord>
    </button>
  )
}

/** Green and red are what a plan is about, so its prices take their place. */
function Plan({
  drawing,
  formatPrice,
}: {
  drawing: Extract<DrawingObject, { type: 'long-position' | 'short-position' }>
  formatPrice: (value: number) => string
}) {
  const { t } = useTranslation()
  const [entry, target] = drawing.points
  const away = (price: number) =>
    formatMove(((price - entry.price) / entry.price) * 100)
  return (
    <dl className="pl-draw-plan">
      <div>
        <dt>{t('chart.drawing.words.target')}</dt>
        <dd className="text-up">{formatPrice(target.price)}</dd>
        <dd>{away(target.price)}</dd>
      </div>
      <div>
        <dt>{t('terminal.trade.entry')}</dt>
        <dd>{formatPrice(entry.price)}</dd>
      </div>
      {drawing.stop === undefined ? null : (
        <div>
          <dt>{t('chart.drawing.words.stop')}</dt>
          <dd className="text-down">{formatPrice(drawing.stop)}</dd>
          <dd>{away(drawing.stop)}</dd>
        </div>
      )}
    </dl>
  )
}
