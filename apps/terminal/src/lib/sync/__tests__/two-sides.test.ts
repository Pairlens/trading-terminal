// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { bringTogether } from '../two-sides'
import type { Items, Seen, Verdict } from '../two-sides'
import { printOf } from '@/lib/value-print'

const seenAs = (items: Items): Seen =>
  Object.fromEntries(
    Object.entries(items).map(([name, value]) => [name, printOf(value)]),
  )

const never = (): Verdict => {
  throw new Error('nothing to decide')
}

describe('one side changed', () => {
  test('new here goes there, new there comes here', () => {
    const result = bringTogether({
      here: { a: 1, mine: 2 },
      there: { a: 1, theirs: 3 },
      seen: seenAs({ a: 1 }),
      decide: never,
    })
    expect(result.forHere).toEqual({ theirs: 3 })
    expect(result.forThere).toEqual({ a: 1, mine: 2, theirs: 3 })
    expect(result.lost).toEqual({})
  })

  test('deleted here is deleted there, and the other way round', () => {
    const result = bringTogether({
      here: { b: 2 },
      there: { a: 1 },
      seen: seenAs({ a: 1, b: 2 }),
      decide: never,
    })
    expect(result.forThere).toEqual({})
    expect(result.forHere).toEqual({ b: undefined })
    expect('b' in result.forHere).toBe(true)
    expect(result.seenBoth).toEqual({})
  })

  test('what was changed is not lost to a deletion on the other side', () => {
    const result = bringTogether({
      here: { a: 'changed' },
      there: { b: 'changed' },
      seen: seenAs({ a: 1, b: 2 }),
      decide: never,
    })
    expect(result.forHere).toEqual({ b: 'changed' })
    expect(result.forThere).toEqual({ a: 'changed', b: 'changed' })
  })

  test('nothing to do is nothing to send', () => {
    const same = { a: { x: 1, y: [1, 2] } }
    const result = bringTogether({
      here: same,
      // The account's database gives the fields back in another order.
      there: { a: { y: [1, 2], x: 1 } },
      seen: {},
      decide: never,
    })
    expect(result.forHere).toEqual({})
    expect(result.forThere).toBeNull()
    expect(result.seenBoth).toEqual(seenAs(same))
  })
})

describe('both sides changed', () => {
  const sides = {
    here: { a: 'here' },
    there: { a: 'there' },
    seen: seenAs({ a: 'before' }),
  }

  test('the account wins: what was here is handed back as lost', () => {
    const result = bringTogether({ ...sides, decide: () => 'there' })
    expect(result.forHere).toEqual({ a: 'there' })
    expect(result.forThere).toBeNull()
    expect(result.lost).toEqual({ a: 'here' })
  })

  test('this device wins', () => {
    const result = bringTogether({ ...sides, decide: () => 'here' })
    expect(result.forHere).toEqual({})
    expect(result.forThere).toEqual({ a: 'here' })
    expect(result.lost).toEqual({})
  })

  test('one made of both goes to both', () => {
    const result = bringTogether({ ...sides, decide: () => ({ both: 'x' }) })
    expect(result.forHere).toEqual({ a: 'x' })
    expect(result.forThere).toEqual({ a: 'x' })
  })

  test('left apart, they stay so until one of them changes', () => {
    const apart = bringTogether({ ...sides, seen: {}, decide: () => 'apart' })
    expect(apart.forHere).toEqual({})
    expect(apart.forThere).toBeNull()

    const again = { ...sides, seen: apart.seenBoth, decide: never }
    expect(bringTogether(again).forThere).toBeNull()
    expect(bringTogether({ ...again, there: { a: 'new' } }).forHere).toEqual({
      a: 'new',
    })
    expect(bringTogether({ ...again, here: { a: 'new' } }).forThere).toEqual({
      a: 'new',
    })
  })
})

test('a send that failed is still a change the next time', () => {
  const sides = {
    here: { made: 1, both: 'here' } as Items,
    there: { gone: 2, both: 'there' } as Items,
    seen: seenAs({ gone: 2 }),
    decide: () => ({ both: 'joined' }),
  }
  const first = bringTogether(sides)
  const second = bringTogether({
    ...sides,
    here: { made: 1, both: 'joined' },
    seen: first.seenHere,
    decide: never,
  })
  expect(second.forThere).toEqual({ made: 1, both: 'joined' })
  expect(second.forHere).toEqual({})
})
