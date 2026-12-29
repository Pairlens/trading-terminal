// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The tools of one family, out of the toolbar. Resting on one draws it on the
 * candles that are on screen, so nobody has to know what a Gann fan is called
 * to find it.
 */
import { useState } from 'react'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import { ToolGlyph } from './tool-glyph'
import type { CSSProperties, KeyboardEvent } from 'react'
import type { TFunction } from 'i18next'
import type { DrawingFamily, DrawingTool } from '@/lib/drawings/tools'
import { useKeybindingLabels } from '@/hooks/use-keybindings'
import { hueVars } from '@/lib/drawings/hue'
import { BY_HAND, OPEN_ENDED } from '@/lib/drawings/tools'
import { drawingToolCommandId } from '@/lib/keybindings/commands'

/** What to do with the pointer once the tool is in hand. */
const howTo = (t: TFunction, { tool, points }: DrawingTool): string => {
  if (tool === 'text') return t('chart.drawing.how.text')
  if (tool === 'callout') return t('chart.drawing.how.callout')
  if (points === BY_HAND) return t('chart.drawing.how.byHand')
  if (points === OPEN_ENDED) return t('chart.drawing.how.openEnded')
  if (points === 1) return t('chart.drawing.how.one')
  if (points === 2) return t('chart.drawing.how.two')
  return t('chart.drawing.how.more', { points })
}

/** Three beside each other. Four are two rows of two. */
const columnsFor = (count: number): number =>
  count > 4 ? 3 : count === 4 ? 2 : count

export type ToolTrayProps = {
  family: DrawingFamily
  activeKey: string | null
  colorOf: (tool: DrawingTool) => string
  isFavorite: (key: string) => boolean
  onToggleFavorite: (key: string) => void
  onPick: (tool: DrawingTool) => void
  /** Drawn on the chart to be looked at. Null when the pointer is elsewhere. */
  onLook: (tool: DrawingTool | null) => void
}

export function ToolTray({
  family,
  activeKey,
  colorOf,
  isFavorite,
  onToggleFavorite,
  onPick,
  onLook,
}: ToolTrayProps) {
  const { t } = useTranslation()
  const keybindingLabel = useKeybindingLabels()
  const [looked, setLooked] = useState<DrawingTool | null>(null)
  const columns = columnsFor(family.tools.length)
  const shortcut = looked && keybindingLabel(drawingToolCommandId(looked.tool))

  const look = (tool: DrawingTool | null) => {
    if (tool === looked) return
    setLooked(tool)
    onLook(tool)
  }

  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: columns,
      ArrowUp: -columns,
    }[event.key]
    if (step === undefined) return
    event.preventDefault()
    const tiles = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('[data-tile]'),
    ]
    const at = tiles.findIndex((tile) => tile === document.activeElement)
    tiles[at === -1 ? 0 : at + step]?.focus()
  }

  return (
    <>
      <h3 className="draw-tray-title">{t(family.labelKey)}</h3>
      <div
        role="group"
        aria-label={t(family.labelKey)}
        className="draw-tray-tiles"
        style={{ gridTemplateColumns: `repeat(${columns}, 88px)` }}
        onKeyDown={walk}
        onPointerLeave={() => look(null)}
      >
        {family.tools.map((tool) => {
          const name = t(tool.labelKey)
          const favorite = isFavorite(tool.key)
          return (
            <div
              key={tool.key}
              className="draw-tile draw-hue"
              data-on={tool.key === activeKey || undefined}
              style={hueVars(colorOf(tool)) as CSSProperties}
              onPointerEnter={(event) => {
                if (event.pointerType !== 'touch') look(tool)
              }}
            >
              <button
                type="button"
                data-tile
                aria-label={name}
                aria-pressed={tool.key === activeKey}
                onFocus={() => look(tool)}
                onClick={() => onPick(tool)}
              >
                <ToolGlyph name={tool.key} size={32} strokeWidth={1.6} />
                <span>{t(tool.shortKey ?? tool.labelKey)}</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                className="draw-tile-star"
                data-on={favorite || undefined}
                aria-pressed={favorite}
                aria-label={t(
                  favorite
                    ? 'chart.drawing.removeFromFavorites'
                    : 'chart.drawing.addToFavorites',
                )}
                onClick={() => onToggleFavorite(tool.key)}
              >
                <Star aria-hidden />
              </button>
            </div>
          )
        })}
      </div>
      <p className="draw-tray-how">
        {looked ? howTo(t, looked) : t('chart.drawing.how.idle')}
        {shortcut ? <Kbd className="ml-1.5">{shortcut}</Kbd> : null}
      </p>
    </>
  )
}
