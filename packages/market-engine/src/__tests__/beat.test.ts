// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { BEAT_MS, Beat } from '../beat'
import { StreamThrottle } from '../throttle'

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Just after a beat, so that what a test asks for is due on the same one. */
async function justAfterABeat() {
  await sleep(BEAT_MS - (performance.now() % BEAT_MS) + 5)
}

/**
 * Which macrotask is running. React draws all the state set in one task as one
 * update, so two deliveries with the same number cost one render.
 */
function countTasks() {
  let task = 0
  let open = false
  return () => {
    if (!open) {
      open = true
      task++
      queueMicrotask(() => {
        open = false
      })
    }
    return task
  }
}

describe('Beat', () => {
  it('runs everything that is due on one beat in one task', async () => {
    const beat = new Beat()
    const taskNow = countTasks()
    const tasks: Array<number> = []
    await justAfterABeat()
    for (let i = 0; i < 40; i++) {
      beat.at(performance.now(), () => tasks.push(taskNow()))
    }
    expect(tasks).toEqual([])
    await sleep(BEAT_MS + 30)
    expect(tasks).toHaveLength(40)
    expect(new Set(tasks).size).toBe(1)
  })

  it('waits for the beat nearest to when something is due', async () => {
    const beat = new Beat()
    await justAfterABeat()
    const start = performance.now()
    const at: Array<number> = []
    beat.at(start + 2 * BEAT_MS, () => at.push(performance.now() - start))
    await sleep(3 * BEAT_MS)
    // The second one from here, although it was due 5ms after it.
    expect(at[0]).toBeGreaterThan(BEAT_MS * 1.5)
    expect(at[0]).toBeLessThan(BEAT_MS * 2.5)
  })

  it('does not run what was taken off, not even by one on the same beat', async () => {
    const beat = new Beat()
    const ran: Array<string> = []
    const takeOff = beat.at(performance.now(), () => ran.push('taken off'))
    beat.at(performance.now(), () => {
      ran.push('closes its neighbour')
      closeNeighbour()
    })
    const closeNeighbour = beat.at(performance.now(), () =>
      ran.push('neighbour'),
    )
    takeOff()
    await sleep(BEAT_MS * 2)
    expect(ran).toEqual(['closes its neighbour'])
  })

  it('serves an earlier beat than the one it was set for', async () => {
    const beat = new Beat()
    const ran: Array<string> = []
    const off = beat.at(performance.now() + 5_000, () => ran.push('late'))
    beat.at(performance.now(), () => ran.push('early'))
    await sleep(BEAT_MS * 2)
    expect(ran).toEqual(['early'])
    off()
  })
})

describe('StreamThrottle on the beat', () => {
  it('hands out the prices of a whole list together', async () => {
    const throttle = new StreamThrottle()
    const taskNow = countTasks()
    const tasks: Array<number> = []
    const rows = Array.from({ length: 30 }, () =>
      throttle.wrap<number>('ticker', () => tasks.push(taskNow())),
    )
    // The first price of a row never waits.
    for (const row of rows) row(1)
    expect(tasks).toHaveLength(30)

    await sleep(300)
    tasks.length = 0
    await justAfterABeat()
    // Every row was silent for longer than its interval, and they trade at
    // moments of their own.
    for (const row of rows) {
      row(2)
      await sleep(1)
    }
    await sleep(BEAT_MS * 2)
    expect(tasks).toHaveLength(30)
    expect(new Set(tasks).size).toBeLessThanOrEqual(2)
    for (const row of rows) row.cancel()
  })

  it('delivers the newest price, once', async () => {
    const throttle = new StreamThrottle()
    const received: Array<number> = []
    const row = throttle.wrap<number>('ticker', (n) => received.push(n))
    row(1)
    await sleep(300)
    row(2)
    row(3)
    await sleep(BEAT_MS * 2)
    expect(received).toEqual([1, 3])
    row.cancel()
  })

  it('keeps a busy book at its own pace', async () => {
    const throttle = new StreamThrottle()
    let frames = 0
    const book = throttle.wrap<number>('orderbook', () => frames++)
    const end = performance.now() + 1_000
    while (performance.now() < end) {
      book(1)
      await sleep(7)
    }
    // Every 250ms, and the one that goes out at once.
    expect(frames).toBeGreaterThanOrEqual(3)
    expect(frames).toBeLessThanOrEqual(6)
    book.cancel()
  })

  it('a book that was silent does not wait', async () => {
    const throttle = new StreamThrottle()
    const received: Array<number> = []
    const book = throttle.wrap<number>('orderbook', (n) => received.push(n))
    book(1)
    await sleep(300)
    book(2)
    expect(received).toEqual([1, 2])
    book.cancel()
  })
})
