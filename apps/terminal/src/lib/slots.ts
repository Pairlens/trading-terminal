// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * So many at once, and whoever comes later waits until one of them is done.
 *
 * Counted for each name by itself: an exchange that takes its time holds up
 * what is asked of that exchange and nothing else.
 */

type Line = { taken: number; waiting: Array<() => void> }

export type Slots = {
  /** Runs this once there is room, and makes room when it is over. */
  run: <T>(name: string, atOnce: number, work: () => Promise<T>) => Promise<T>
}

export function createSlots(): Slots {
  const lines = new Map<string, Line>()
  return {
    run: async (name, atOnce, work) => {
      const line = lines.get(name) ?? { taken: 0, waiting: [] }
      lines.set(name, line)
      if (line.taken < atOnce) line.taken++
      // Whoever is done hands its place on, so `taken` is right already.
      else await new Promise<void>((go) => line.waiting.push(go))
      try {
        return await work()
      } finally {
        const next = line.waiting.shift()
        if (next) next()
        else if (--line.taken === 0) lines.delete(name)
      }
    },
  }
}
