// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Sync that did not get through is done again: after five seconds, then each
 * time after twice as long, up to every five minutes, and right away when the
 * computer is back online.
 */

const FIRST_MS = 5_000
const LONGEST_MS = 5 * 60_000
/** What a server that says "too many requests" gets when it names no time. */
const TOO_MANY_MS = 60_000

/**
 * The server could not be asked, or could not answer right now. The one kind
 * of failure where asking again can help: a "no" stays a "no".
 */
export class OutOfReach extends Error {
  constructor(
    reason: string,
    /** The server asked to be left alone for this long. */
    readonly wait = 0,
  ) {
    super(reason)
    this.name = 'OutOfReach'
  }
}

/** An answer that says nothing about what was asked. */
export function outOfReach(response: Response): OutOfReach | null {
  const { status } = response
  if (status === 429) {
    const seconds = Number(response.headers.get('Retry-After'))
    return new OutOfReach(
      'HTTP 429',
      seconds > 0 ? seconds * 1000 : TOO_MANY_MS,
    )
  }
  if (status >= 500 || status === 408 || status === 425) {
    return new OutOfReach(`HTTP ${status}`)
  }
  return null
}

type Job = () => Promise<void>

export type TryAgainOptions = {
  firstMs?: number
  /** 0 to 1. Spreads the devices that all lost the same server. */
  random?: () => number
}

export class TryAgain {
  private jobs = new Map<string, Job>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private due = 0
  private tries = 0
  private running = false
  private firstMs: number
  private random: () => number

  constructor({ firstMs = FIRST_MS, random = Math.random }: TryAgainOptions) {
    this.firstMs = firstMs
    this.random = random
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.now)
    }
  }

  /** Whether something still has to be done again. */
  get waiting(): boolean {
    return this.jobs.size > 0
  }

  /**
   * Do this again later. The same name twice is one job: it reads what there
   * is to send when its turn comes.
   */
  later(name: string, job: Job, error: OutOfReach): void {
    this.jobs.set(name, job)
    const step = Math.min(this.firstMs * 2 ** this.tries, LONGEST_MS)
    this.wake(Math.max(step / 2 + (step / 2) * this.random(), error.wait))
  }

  /** It got through by another way, or is not wanted any more. */
  done(name: string): void {
    if (!this.jobs.delete(name) || this.waiting || this.running) return
    this.rest()
  }

  /** Nothing of this is wanted any more. */
  clear(): void {
    this.jobs.clear()
    this.rest()
  }

  stop(): void {
    this.clear()
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.now)
    }
  }

  /** Nothing waits: the next failure starts from five seconds. */
  private rest(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.tries = 0
  }

  /** The later of two wishes counts, or a busy server is asked too soon. */
  private wake(ms: number): void {
    const due = Date.now() + ms
    if (this.timer) {
      if (due <= this.due) return
      clearTimeout(this.timer)
    }
    this.due = due
    this.timer = setTimeout(this.now, ms)
  }

  private now = (): void => {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.running || !this.waiting) return
    const jobs = [...this.jobs.values()]
    this.jobs.clear()
    this.tries += 1
    this.running = true
    void Promise.allSettled(jobs.map((job) => job())).then(() => {
      this.running = false
      if (!this.waiting) this.rest()
    })
  }
}
