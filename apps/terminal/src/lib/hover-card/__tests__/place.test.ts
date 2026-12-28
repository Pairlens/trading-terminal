// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  CARD_WIDTH,
  standAt,
  standBeside,
  standByWord,
  visiblePart,
} from '../place'
import type { Rect } from '../place'

const column = (x: number, w: number): Rect => ({ x, y: 60, w, h: 800 })

describe('standBeside', () => {
  const four = [
    column(60, 330),
    column(400, 330),
    column(740, 330),
    column(1080, 330),
  ]

  test('exactly over the next list, towards the middle of the board', () => {
    const stands = four.map((home) => standBeside(home, four))
    expect(stands.map((stand) => stand!.side)).toEqual([
      'right',
      'right',
      'left',
      'left',
    ])
    expect(stands.map((stand) => stand!.x)).toEqual([400, 740, 400, 740])
    for (const stand of stands) {
      expect(stand!.w).toBe(330)
      expect(stand!.over).not.toBeNull()
    }
  })

  test('beside a chart it keeps its own size and hides nothing', () => {
    const board = [column(60, 300), column(370, 900)]
    expect(standBeside(board[0], board)).toEqual({
      side: 'right',
      x: 370,
      w: CARD_WIDTH,
      over: null,
    })
    expect(
      standBeside(column(970, 300), [column(60, 900), column(970, 300)]),
    ).toMatchObject({ side: 'left', x: 960 - CARD_WIDTH, over: null })
  })

  test('over lists too narrow to read it on', () => {
    const board = [0, 1, 2, 3, 4].map((i) => column(60 + i * 220, 210))
    const stand = standBeside(board[0], board)!
    expect(stand.w).toBe(CARD_WIDTH)
    expect(stand.over).toBeNull()
  })

  test('the last list of an uneven board still goes left', () => {
    const board = [column(60, 200), column(270, 1000)]
    expect(standBeside(board[1], board)!.side).toBe('left')
  })

  test('a board of one column has nowhere to put it', () => {
    expect(standBeside(column(60, 900), [column(60, 900)])).toBeNull()
  })
})

describe('standAt', () => {
  const bounds = { top: 60, bottom: 860 }
  const row = (y: number): Rect => ({ x: 72, y, w: 300, h: 57 })
  const H = 560

  test('stays put while the rows beside it change', () => {
    const { top } = standAt(row(400), H, bounds, null, true)
    for (const y of [340, 460, 520]) {
      expect(standAt(row(y), H, bounds, top, true).top).toBe(top)
    }
  })

  test('follows a row that would leave it', () => {
    const { top } = standAt(row(790), H, bounds, 100, true)
    expect(top).toBeGreaterThan(100)
    expect(top + H).toBeGreaterThanOrEqual(847)
    expect(top + H).toBeLessThanOrEqual(bounds.bottom)
  })

  test('lines its end up with the first and the last row', () => {
    expect(standAt(row(62), H, bounds, null, true)).toEqual({
      top: 62,
      flushTop: true,
      flushBottom: false,
    })
    const last = standAt(row(803), H, bounds, null, true)
    expect(last.top + H).toBe(860)
    expect(last.flushBottom).toBe(true)
  })

  test('a window too short for it shows its beginning', () => {
    expect(standAt(row(300), 900, bounds, null, true).top).toBe(bounds.top)
  })

  test('a block is not joined, so its top is simply its own', () => {
    expect(
      standAt({ x: 0, y: 200, w: 300, h: 260 }, H, bounds, 90, false),
    ).toEqual({ top: 200, flushTop: false, flushBottom: false })
  })
})

test('a row half under the edge of its list counts by the half that shows', () => {
  const scroller = { x: 0, y: 100, w: 300, h: 400 }
  const row = (y: number) => ({ x: 0, y, w: 300, h: 57 })
  expect(visiblePart(row(80), scroller)).toMatchObject({ y: 100, h: 37 })
  expect(visiblePart(row(480), scroller)).toMatchObject({ y: 480, h: 20 })
  expect(visiblePart(row(498), scroller)).toBeNull()
  expect(visiblePart(row(20), scroller)).toBeNull()
})

describe('next to a word', () => {
  const window = { w: 1440, h: 900 }
  const card = { w: 335, h: 440 }
  const word = (x: number, y: number) => ({ x, y, w: 90, h: 18 })

  test('under it, starting where the word starts', () => {
    expect(standByWord([word(600, 200)], card, window)).toEqual({
      x: 600,
      y: 228,
      at: 'under',
    })
  })

  test('over it in the lower half', () => {
    expect(standByWord([word(600, 700)], card, window)).toEqual({
      x: 600,
      y: 250,
      at: 'over',
    })
  })

  test('beside it when neither has the room, without covering it', () => {
    const low = { w: 1440, h: 700 }
    expect(standByWord([word(600, 340)], card, low)).toMatchObject({
      x: 700,
      at: 'right',
    })
    const { x, at } = standByWord([word(1200, 340)], card, low)
    expect(at).toBe('left')
    expect(x + card.w).toBe(1190)
  })

  test('a card that is taller than most asks for more room', () => {
    const tall = { ...card, h: 575 }
    expect(standByWord([word(600, 530)], card, window).at).toBe('over')
    const { at, y } = standByWord([word(600, 530)], tall, window)
    expect(at).toBe('right')
    expect(y).toBeGreaterThanOrEqual(8)
    expect(y + tall.h).toBeLessThanOrEqual(892)
  })

  test('chooses the same side while it is still filling', () => {
    const empty = { ...card, h: 120 }
    for (const y of [60, 300, 420, 480, 800])
      expect(standByWord([word(600, y)], empty, window).at).toBe(
        standByWord([word(600, y)], card, window).at,
      )
  })

  test('a word at the end of a line keeps the card in the window', () => {
    const { x } = standByWord([word(1340, 100)], card, window)
    expect(x + card.w).toBe(1432)
  })

  test('a name over two lines has it under the second, over the first', () => {
    const lines = [word(1200, 200), word(100, 220)]
    expect(standByWord(lines, card, window)).toMatchObject({ x: 100, y: 248 })
    const below = [word(1200, 700), word(100, 720)]
    expect(standByWord(below, card, window)).toMatchObject({ y: 250 })
  })

  test('a window with no room at all still shows its beginning', () => {
    const { y } = standByWord([word(10, 200)], card, { w: 360, h: 420 })
    expect(y).toBe(8)
  })
})
