// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import {
  FIRST_DESK,
  ROOM,
  isOn,
  put,
  seats,
  shapeOf,
  showPanel,
  take,
  targetAt,
} from '../desk-layout'
import type { Desk } from '../desk-layout'

/** Every desk fills its room, whatever was done to it. */
function fills(desk: Desk) {
  const all = seats(desk)
  expect(Math.max(...all.map((s) => s.x + s.width))).toBeCloseTo(
    ROOM.x + ROOM.width,
  )
  for (const column of desk) {
    const mine = all.filter((seat) => seat.column.id === column.id)
    expect(Math.max(...mine.map((s) => s.y + s.height))).toBeCloseTo(
      ROOM.y + ROOM.height,
    )
  }
}

const middleOf = (desk: Desk, cell: string): [number, number] => {
  const seat = seats(desk).find((one) => one.cell.id === cell)!
  return [seat.x + seat.width / 2, seat.y + seat.height / 2]
}

describe('the small desk of the tour', () => {
  it('gives the room of a panel to its neighbours', () => {
    const desk = take(FIRST_DESK, 'book')
    expect(shapeOf(desk)).toBe('chart/positions|trade/watch')
    fills(desk)
  })

  it('stacks a panel on another, in front', () => {
    const target = targetAt(FIRST_DESK, ...middleOf(FIRST_DESK, 'c'))!
    expect(target.zone).toBe('center')
    const desk = put(FIRST_DESK, 'news', target, 'n')
    expect(shapeOf(desk)).toBe('chart/positions|book+news|trade/watch')
    expect(desk[1].cells[0].front).toBe(1)
    expect(showPanel(desk, 'book')[1].cells[0].front).toBe(0)
    fills(desk)
  })

  it('splits a cell above and below', () => {
    const [x] = middleOf(FIRST_DESK, 'a')
    const above = targetAt(FIRST_DESK, x, ROOM.y + 4)!
    expect(above.zone).toBe('top')
    expect(shapeOf(put(FIRST_DESK, 'watch', above, 'n'))).toBe(
      'watch/chart/positions|book|trade',
    )
    const below = targetAt(FIRST_DESK, x, ROOM.y + ROOM.height - 4)!
    expect(shapeOf(put(FIRST_DESK, 'fear', below, 'n'))).toBe(
      'chart/positions/fear|book|trade/watch',
    )
  })

  it('makes a column at the edge of one', () => {
    const [, y] = middleOf(FIRST_DESK, 'c')
    const first = targetAt(FIRST_DESK, ROOM.x + 2, y)!
    expect(first.zone).toBe('left')
    const desk = put(FIRST_DESK, 'book', first, 'n')
    expect(shapeOf(desk)).toBe('book|chart/positions|trade/watch')
    fills(desk)
  })

  it('has no place for a panel far outside it', () => {
    expect(targetAt(FIRST_DESK, ROOM.x - 60, 200)).toBeNull()
    expect(targetAt(FIRST_DESK, 300, ROOM.y + ROOM.height + 30)).toBeNull()
  })

  it('takes a panel back onto an empty desk', () => {
    let desk: Desk = FIRST_DESK
    for (const panel of [
      'chart',
      'book',
      'trade',
      'watch',
      'positions',
    ] as const) {
      desk = take(desk, panel)
    }
    expect(desk).toEqual([])
    const target = targetAt(desk, 300, 300)!
    const next = put(desk, 'chart', target, 'n')
    expect(isOn(next, 'chart')).toBe(true)
    fills(next)
  })
})
