// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What is on the chart, written on the chart. Press a name to turn its numbers.
import { indicatorOf, inkOf } from './indicators'
import type { BuiltInIndicatorType } from '@pairlens/fast-financial-charts'
import type { Recipe } from './recipe'
import type { Worn } from './indicators'

/** More than this and they hide the candles. */
const MOST = 3

export function Names({
  recipe: { worn, look },
  onChoose,
}: {
  recipe: Recipe
  /** Left out while the demo is a card, where there is nothing to turn. */
  onChoose?: (type: BuiltInIndicatorType) => void
}) {
  const on = (where: string) =>
    worn.filter(({ type }) => indicatorOf(type).pane === where)
  const name = ({ type, ink }: Worn) => (
    <button
      key={type}
      type="button"
      disabled={!onChoose}
      onClick={() => onChoose?.(type)}
    >
      <i style={{ background: inkOf(look, ink) }} />
      {indicatorOf(type).name}
    </button>
  )
  const over = on('overlay')
  const shown = over.length > MOST + 1 ? over.slice(0, MOST) : over
  return (
    <>
      <div className="charts-names">
        {shown.map(name)}
        {shown.length < over.length && (
          <button
            type="button"
            disabled={!onChoose}
            onClick={() => onChoose?.(over[MOST].type)}
          >
            {over.length - MOST} more
          </button>
        )}
      </div>
      <div className="charts-names charts-names-under">
        {on('separate').map(name)}
      </div>
    </>
  )
}
