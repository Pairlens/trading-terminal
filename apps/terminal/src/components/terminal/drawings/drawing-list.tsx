// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything that is drawn on a chart, in the order it lies on it. What is on
 * top is in front. The candles are a row too, and the ones behind them come out
 * from under it.
 */
import { memo, useMemo, useRef } from 'react'
import {
  ChartCandlestick,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ToolGlyph } from './tool-glyph'
import { useRowInHand } from './use-row-in-hand'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'

import type { ListActions } from './use-list-actions'
import { hueVars } from '@/lib/drawings/hue'
import { CANDLES_ROW, moveRow, rowsOf } from '@/lib/drawings/rows'
import { toolOfDrawing } from '@/lib/drawings/tools'
import { nameOf, whatOf } from '@/lib/drawings/words'

type DrawingListProps = {
  drawings: ReadonlyArray<DrawingObject>
  selectedId: string | null
  actions: ListActions
  formatPrice: (value: number) => string
  /** Rows for a finger: the handle is always there, and less beside it. */
  phone?: boolean
  /** On to its colours and lines, where no bar stands beside the drawing. */
  onEdit?: () => void
}

export function DrawingList({
  drawings,
  selectedId,
  actions,
  formatPrice,
  phone = false,
  onEdit,
}: DrawingListProps) {
  const { t } = useTranslation()
  const listRef = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => rowsOf(drawings), [drawings])
  const byId = useMemo(
    () => new Map(drawings.map((drawing) => [drawing.id, drawing])),
    [drawings],
  )
  const candles = rows.indexOf(CANDLES_ROW)
  const { onPointerDown, isHolding } = useRowInHand({
    listRef,
    rows,
    onLook: actions.look,
    onDrop: actions.arrange,
  })

  const pick = (id: string) => {
    if (isHolding()) return
    actions.select(id)
  }

  /** Up and down go through the rows. With Alt they take the row along. */
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
    const row = (event.target as Element).closest<HTMLElement>('[data-row]')
    const id = row?.dataset.row
    if (!step || !id) return
    event.preventDefault()
    event.stopPropagation()
    const at = rows.indexOf(id)
    const to = at + step
    if (to < 0 || to >= rows.length) return
    if (!event.altKey) {
      listRef.current
        ?.querySelectorAll<HTMLElement>('[data-row] > [data-face]')
        [to]?.focus()
    } else if (id === CANDLES_ROW) {
      actions.arrange(moveRow(rows, at, to))
    } else {
      actions.step(id, step < 0 ? 'forward' : 'backward')
    }
  }

  return (
    <div
      ref={listRef}
      role="list"
      aria-label={t('chart.drawing.list.title')}
      className="draw-list"
      data-phone={phone || undefined}
      data-pull-list={phone || undefined}
      onPointerDown={onPointerDown}
      onPointerLeave={() => actions.light(null)}
      onKeyDown={onKeyDown}
    >
      {rows.map((id, index) => {
        const drawing = byId.get(id)
        if (!drawing) return <CandlesRow key={CANDLES_ROW} />
        return (
          <DrawingRow
            key={id}
            drawing={drawing}
            isUnder={index > candles}
            isSelected={id === selectedId}
            phone={phone}
            actions={actions}
            formatPrice={formatPrice}
            onPick={pick}
            onEdit={onEdit}
          />
        )
      })}
      <i aria-hidden className="draw-list-slot" />
    </div>
  )
}

const Grip = () => (
  <span data-grip data-no-pull className="draw-row-grip" aria-hidden>
    <GripVertical />
  </span>
)

function CandlesRow() {
  const { t } = useTranslation()
  return (
    <div role="listitem" className="draw-row" data-row={CANDLES_ROW}>
      <Grip />
      <div
        data-face
        tabIndex={0}
        role="button"
        aria-label={t('chart.drawing.list.candlesHint')}
        className="draw-row-face"
      >
        <i className="draw-row-icon">
          <ChartCandlestick />
        </i>
        <span>
          <b>{t('chart.drawing.list.candles')}</b>
        </span>
      </div>
    </div>
  )
}

const DrawingRow = memo(function DrawingRow({
  drawing,
  isUnder,
  isSelected,
  phone,
  actions,
  formatPrice,
  onPick,
  onEdit,
}: {
  drawing: DrawingObject
  isUnder: boolean
  isSelected: boolean
  phone: boolean
  actions: ListActions
  formatPrice: (value: number) => string
  onPick: (id: string) => void
  onEdit?: () => void
}) {
  const { t, i18n } = useTranslation()
  const { id } = drawing
  const tool = toolOfDrawing(drawing)
  const what = whatOf(drawing, t, {
    price: formatPrice,
    language: i18n.language,
  })
  const isHidden = !drawing.visible
  const isLocked = drawing.locked === true

  return (
    <div
      role="listitem"
      className="draw-row draw-hue"
      data-row={id}
      data-under={isUnder ? '' : undefined}
      data-selected={isSelected || undefined}
      data-hidden={isHidden || undefined}
      style={hueVars(drawing.color) as CSSProperties}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') actions.light(id)
      }}
    >
      <Grip />
      <button
        type="button"
        data-face
        className="draw-row-face"
        aria-pressed={isSelected}
        onClick={() => onPick(id)}
      >
        <i className="draw-row-icon">
          {tool ? <ToolGlyph name={tool.key} size={22} /> : null}
        </i>
        <span>
          <b>{nameOf(drawing, t)}</b>
          {what ? <em>{what}</em> : null}
        </span>
      </button>
      {isSelected && onEdit ? (
        <RowButton label={t('chart.drawing.list.edit')} onClick={onEdit}>
          <SlidersHorizontal />
        </RowButton>
      ) : null}
      {phone ? null : (
        <RowButton
          label={t(
            isLocked ? 'chart.drawing.bar.unlock' : 'chart.drawing.bar.lock',
          )}
          isOn={isLocked}
          onClick={() => actions.change(id, { locked: !isLocked })}
        >
          <Lock />
        </RowButton>
      )}
      <RowButton
        label={t(
          isHidden ? 'chart.drawing.list.show' : 'chart.drawing.list.hide',
        )}
        isOn={isHidden}
        onClick={() => actions.change(id, { visible: isHidden })}
      >
        {isHidden ? <EyeOff /> : <Eye />}
      </RowButton>
      {phone ? null : (
        <RowButton
          label={t('chart.drawing.bar.delete')}
          onClick={() => actions.remove(id)}
        >
          <Trash2 />
        </RowButton>
      )}
    </div>
  )
})

function RowButton({
  label,
  isOn,
  onClick,
  children,
}: {
  label: string
  isOn?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      data-act
      data-on={isOn || undefined}
      className="draw-row-button"
      aria-label={label}
      aria-pressed={isOn}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** Everything at once, below the list. */
export function DrawingListFoot({
  drawings,
  actions,
  phone = false,
}: {
  drawings: ReadonlyArray<DrawingObject>
  actions: ListActions
  phone?: boolean
}) {
  const { t } = useTranslation()
  const isAllHidden = drawings.every(({ visible }) => !visible)
  return (
    <footer className="draw-list-foot" data-phone={phone || undefined}>
      <button type="button" onClick={() => actions.showAll(isAllHidden)}>
        {t(
          isAllHidden
            ? 'chart.drawing.list.showAll'
            : 'chart.drawing.list.hideAll',
        )}
      </button>
      <button type="button" onClick={actions.clear}>
        {t('chart.drawing.list.clearAll')}
      </button>
    </footer>
  )
}
