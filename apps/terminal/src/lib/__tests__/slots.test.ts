// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { createSlots } from '../slots'

/** Work that ends when somebody says so. */
function held(log: Array<string>, name: string) {
  let end = (_?: Error): void => {}
  const over = new Promise<void>((resolve, reject) => {
    end = (error) => (error ? reject(error) : resolve())
  })
  return {
    work: () => {
      log.push(name)
      return over
    },
    end: (error?: Error) => end(error),
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('so many at once', () => {
  it('lets the next one in when one is done, first come, first served', async () => {
    const slots = createSlots()
    const log: Array<string> = []
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((name) => held(log, name))
    for (const { work } of [a, b, c, d]) void slots.run('okx', 2, work)
    await settle()
    expect(log).toEqual(['a', 'b'])
    b.end()
    await settle()
    expect(log).toEqual(['a', 'b', 'c'])
    a.end()
    c.end()
    await settle()
    expect(log).toEqual(['a', 'b', 'c', 'd'])
  })

  it('does not let one exchange hold up another', async () => {
    const slots = createSlots()
    const log: Array<string> = []
    const slow = held(log, 'slow')
    void slots.run('kraken', 1, slow.work)
    void slots.run('kraken', 1, held(log, 'behind it').work)
    void slots.run('okx', 1, held(log, 'elsewhere').work)
    await settle()
    expect(log).toEqual(['slow', 'elsewhere'])
  })

  it('makes room after one that failed', async () => {
    const slots = createSlots()
    const log: Array<string> = []
    const bad = held(log, 'bad')
    const failed = slots.run('okx', 1, bad.work)
    void slots.run('okx', 1, held(log, 'next').work)
    bad.end(new Error('no answer'))
    await expect(failed).rejects.toThrow('no answer')
    await settle()
    expect(log).toEqual(['bad', 'next'])
  })
})
