// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * All the drawing tools, in the eight families of the computer's toolbar. The
 * chips on top go to a family, and say which one is on the screen. Picking a
 * tool closes the sheet and puts it in the row under the chart.
 */
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PRESS } from '../primitives/press'
import { FitWord } from './fit-word'
import { SheetHead } from './sheet-head'
import { useRecentTools } from './use-recent-tools'
import type { CSSProperties, RefObject } from 'react'

import type { DrawingFamilyId, DrawingTool } from '@/lib/drawings/tools'
import { ToolGlyph } from '@/components/terminal/drawings/tool-glyph'
import { drawingToolKey } from '@/lib/chart-drawing-tools'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { drawingHue } from '@/lib/drawing-look'
import { hueVars } from '@/lib/drawings/hue'
import { DRAWING_FAMILIES } from '@/lib/drawings/tools'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** How far under the chips a family begins to be the one that is looked at. */
const READING_LINE = 48
/** The list has come to rest when it said nothing for this long. */
const AT_REST_MS = 140

export default memo(function DrawingToolsPanel({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { activeTool, activeToolMeta, drawingStyleDefaults } = useChartConfig()
  const { applyTool } = useChartActions()
  const { tools: recent, take } = useRecentTools()
  // The order it was opened with. A list that turns around while it leaves is
  // the last thing somebody sees of it.
  const [shown, setShown] = useState({ open, recent })
  if (shown.open !== open) setShown({ open, recent })

  const listRef = useRef<HTMLDivElement>(null)
  const { family, goTo } = useFamilyInView(listRef)

  const activeKey = activeTool
    ? drawingToolKey(activeTool, activeToolMeta)
    : null
  const pick = (tool: DrawingTool) => {
    applyTool(tool.tool, tool.meta)
    take(tool.key)
    onClose()
  }
  const tiles = (tools: ReadonlyArray<DrawingTool>) => (
    <div className="grid grid-cols-4 gap-[7px]">
      {tools.map((tool) => (
        <button
          aria-label={t(tool.labelKey)}
          aria-pressed={tool.key === activeKey}
          className="pl-draw-tile draw-hue pl-press"
          key={tool.key}
          onClick={() => pick(tool)}
          style={
            hueVars(
              drawingStyleDefaults[tool.tool]?.color ?? drawingHue(tool.tool),
            ) as CSSProperties
          }
          type="button"
          {...PRESS}
        >
          <ToolGlyph name={tool.key} size={30} strokeWidth={1.7} />
          <FitWord>{t(tool.shortKey ?? tool.labelKey)}</FitWord>
        </button>
      ))}
    </div>
  )

  return (
    <>
      <SheetHead onClose={onClose} title={t('mobile.chart.draw')} />
      <Chips family={family} onPick={goTo} />
      <div
        className="pl-pane-scroll relative min-h-0 flex-1 px-4 pb-4"
        ref={listRef}
      >
        <h2 className="pl-draw-family">{t('mobile.drawing.usedLast')}</h2>
        {tiles(shown.recent)}
        {DRAWING_FAMILIES.map(({ id, labelKey, tools }) => (
          <section data-family={id} key={id}>
            <h2 className="pl-draw-family">{t(labelKey)}</h2>
            {tiles(tools)}
          </section>
        ))}
      </div>
    </>
  )
})

function Chips({
  family,
  onPick,
}: {
  family: DrawingFamilyId
  onPick: (id: DrawingFamilyId) => void
}) {
  const { t } = useTranslation()
  const rowRef = useRef<HTMLDivElement>(null)
  // The one that is lit stays in sight.
  useEffect(() => {
    const row = rowRef.current
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!row || !chip) return
    row.scrollTo({
      left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
  }, [family])
  return (
    <div className="pl-draw-chips" data-no-pull ref={rowRef}>
      {DRAWING_FAMILIES.map(({ id, labelKey, tools }) => (
        <button
          aria-pressed={id === family}
          className="pl-press"
          key={id}
          onClick={() => onPick(id)}
          style={hueVars(drawingHue(tools[0].tool)) as CSSProperties}
          type="button"
          {...PRESS}
        >
          {t(labelKey)}
        </button>
      ))}
    </div>
  )
}

/** Which family is being read, and the way to another one. */
function useFamilyInView(listRef: RefObject<HTMLElement | null>): {
  family: DrawingFamilyId
  goTo: (id: DrawingFamilyId) => void
} {
  const [family, setFamily] = useState<DrawingFamilyId>(DRAWING_FAMILIES[0].id)
  /** On its way to one that was pressed: the ones it passes are not read. */
  const isGoing = useRef(false)

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    let rest = 0
    const read = () => {
      const isAtTheEnd =
        list.scrollTop + list.clientHeight >= list.scrollHeight - 2
      const sections = [
        ...list.querySelectorAll<HTMLElement>('[data-family]'),
      ].filter(
        ({ offsetTop }) =>
          isAtTheEnd || offsetTop <= list.scrollTop + READING_LINE,
      )
      const id = sections.at(-1)?.dataset.family ?? DRAWING_FAMILIES[0].id
      setFamily(id as DrawingFamilyId)
    }
    const onScroll = () => {
      window.clearTimeout(rest)
      rest = window.setTimeout(() => {
        isGoing.current = false
      }, AT_REST_MS)
      if (!isGoing.current) read()
    }
    list.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.clearTimeout(rest)
      list.removeEventListener('scroll', onScroll)
    }
  }, [listRef])

  const goTo = useCallback(
    (id: DrawingFamilyId) => {
      const list = listRef.current
      const section = list?.querySelector<HTMLElement>(`[data-family="${id}"]`)
      setFamily(id)
      if (!list || !section) return
      const isStill = prefersReducedMotion()
      isGoing.current = true
      list.scrollTo({
        top: section.offsetTop,
        behavior: isStill ? 'auto' : 'smooth',
      })
    },
    [listRef],
  )
  return { family, goTo }
}
