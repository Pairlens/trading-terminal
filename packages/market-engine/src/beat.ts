// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** Eight a second. Every interval of `StreamThrottle` is a multiple of it. */
export const BEAT_MS = 125

/**
 * One clock for everything that waits its turn to reach the screen.
 *
 * A board holds dozens of live streams, and each used to wait on a timer of
 * its own. Forty prices a second is then forty moments a second, and to React
 * every moment is a render, a style pass and a paint, however small. Handed
 * out together the same forty prices are eight renders, because React takes
 * all the state set in one task as one update.
 *
 * Beats are counted from the start of the page, so whoever comes later is on
 * the same ones. Nothing runs while nobody waits: a quiet board has no timer.
 */
export class Beat {
  private waiting = new Map<() => void, number>()
  private timer: ReturnType<typeof setTimeout> | null = null
  /** The beat the timer is set for. */
  private next = Infinity

  /**
   * Run `run` on the beat nearest to `dueAt` that is still to come. Returns a
   * function that takes it off again.
   *
   * Nearest, and not the first one after it: a timer fires a millisecond or
   * two late, and what is due 250ms after such a beat would slip to the third
   * one instead of the second, for good.
   */
  at(dueAt: number, run: () => void): () => void {
    // One entry per call, also for a function that waits twice.
    const entry = () => run()
    const beat = Math.max(
      Math.round(dueAt / BEAT_MS),
      Math.floor(performance.now() / BEAT_MS) + 1,
    )
    this.waiting.set(entry, beat)
    if (beat < this.next) this.arm(beat)
    return () => {
      this.waiting.delete(entry)
      if (this.waiting.size === 0) this.disarm()
    }
  }

  private arm(beat: number): void {
    if (this.timer) clearTimeout(this.timer)
    this.next = beat
    this.timer = setTimeout(
      () => this.strike(beat),
      Math.max(0, beat * BEAT_MS - performance.now()),
    )
  }

  private disarm(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.next = Infinity
  }

  private strike(beat: number): void {
    this.disarm()
    const due = [...this.waiting].filter(([, at]) => at <= beat)
    for (const [entry] of due) {
      // Taken off by one that ran just before it, for example a pane that
      // closed: it must not run after that.
      if (!this.waiting.delete(entry)) continue
      try {
        entry()
      } catch (error) {
        // One that throws may not take the others with it. It still has to
        // surface, as it would have from a timer of its own.
        setTimeout(() => {
          throw error
        }, 0)
      }
    }
    if (this.waiting.size > 0) this.arm(Math.min(...this.waiting.values()))
  }
}

/** The one the terminal draws on. */
export const beat = new Beat()
