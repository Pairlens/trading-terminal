// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { lastFirst, middleSquare } from '../small-picture'

/** A job that runs until it is told to stop, and says when it started. */
function jobs() {
  const started: Array<string> = []
  const finish = new Map<string, () => void>()
  const job = (name: string) => () => {
    started.push(name)
    return new Promise<void>((done) => finish.set(name, done))
  }
  const end = async (name: string) => {
    finish.get(name)!()
    await Bun.sleep(0)
  }
  return { started, job, end }
}

describe('lastFirst', () => {
  test('a fast scroll does not start every picture it passes', async () => {
    const { started, job, end } = jobs()
    const enter = lastFirst(2)
    for (const name of ['a', 'b', 'c', 'd', 'e']) enter(job(name))
    expect(started).toEqual(['a', 'b'])
    await end('a')
    expect(started).toEqual(['a', 'b', 'e'])
    await end('b')
    await end('e')
    expect(started).toEqual(['a', 'b', 'e', 'd', 'c'])
  })

  test('a row that is gone before its turn is not fetched', async () => {
    const { started, job, end } = jobs()
    const enter = lastFirst(1)
    enter(job('a'))
    const leave = enter(job('b'))
    enter(job('c'))
    leave()
    await end('a')
    await end('c')
    expect(started).toEqual(['a', 'c'])
  })
})

describe('middleSquare', () => {
  test('fills the square from the middle, whichever way the picture lies', () => {
    expect(middleSquare(3000, 2000)).toEqual({ x: 500, y: 0, side: 2000 })
    expect(middleSquare(3277, 4097)).toEqual({ x: 0, y: 410, side: 3277 })
    expect(middleSquare(400, 400)).toEqual({ x: 0, y: 0, side: 400 })
  })
})
