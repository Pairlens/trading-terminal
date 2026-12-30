// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'bun:test'
import { Packed } from '../core/protobuf'
import { pack } from './packed'

const bytes = (...all: Array<number>) => Uint8Array.from(all)

describe('a packed message', () => {
  it('has numbers and texts by their field', () => {
    // The first example of the format's own manual, and its second.
    expect(new Packed(bytes(0x08, 0x96, 0x01)).number(1)).toBe(150)
    const said = new Packed(
      bytes(0x12, 0x07, 0x74, 0x65, 0x73, 0x74, 0x69, 0x6e, 0x67),
    )
    expect(said.text(2)).toBe('testing')
  })

  it('has long numbers, fields far up and texts of any language', () => {
    const at = 1_798_599_540_123
    const said = new Packed(pack([6, at], [303, 'x'], [3, '奶蛙USDT']))
    expect(said.number(6)).toBe(at)
    expect(said.text(303)).toBe('x')
    expect(said.text(3)).toBe('奶蛙USDT')
    expect(new Packed(pack([1, -5])).number(1)).toBe(-5)
  })

  it('has messages inside of it, once or many times', () => {
    const level = (price: string, size: string) => pack([1, price], [2, size])
    const said = new Packed(
      pack([313, pack([1, level('2', '10')], [1, level('3', '20')])]),
    )
    const asks = said.one(313)?.each(1) ?? []
    expect(asks.map((each) => [each.text(1), each.text(2)])).toEqual([
      ['2', '10'],
      ['3', '20'],
    ])
    expect(said.one(314)).toBeNull()
    expect(said.each(314)).toEqual([])
  })

  it('says nothing and 0 for what was left out', () => {
    const said = new Packed(pack([1, 'here']))
    expect([said.text(2), said.number(2), said.has(2)]).toEqual(['', 0, false])
    expect(said.has(1)).toBe(true)
  })

  it('takes the last one when a field is there twice', () => {
    expect(new Packed(pack([1, 'old'], [1, 'new'])).text(1)).toBe('new')
  })

  it('goes past what it does not know', () => {
    const eight = [0x19, 1, 2, 3, 4, 5, 6, 7, 8]
    const four = [0x25, 1, 2, 3, 4]
    const said = new Packed(bytes(...eight, ...four, ...pack([1, 'here'])))
    expect(said.text(1)).toBe('here')
  })

  it('refuses one that is cut off or is something else', () => {
    const whole = pack([1, 'a longer text'])
    const cut = () => new Packed(whole.subarray(0, 6))
    expect(cut).toThrow('cut off')
    expect(() => new Packed(bytes(0x08, 0x80))).toThrow('cut off')
    expect(() => new Packed(bytes(0x0b))).toThrow('unknown kind')
    expect(() => new Packed(bytes(0x02, 0x00))).toThrow('without a number')
    const endless = bytes(0x08, ...Array.from({ length: 11 }, () => 0xff))
    expect(() => new Packed(endless)).toThrow('never ends')
  })
})
