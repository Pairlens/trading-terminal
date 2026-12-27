// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One request per question, for everybody who asks it.
 *
 * Whoever comes while it is on its way waits for the same answer, and whoever
 * comes within `ttlMs` of it gets it from here. A failure is handed to those
 * who waited for it and then forgotten.
 */
export class SharedReads<T> {
  private readonly kept = new Map<
    string,
    { answeredAt: number | null; answer: Promise<T> }
  >()

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  read(key: string, ask: () => Promise<T>): Promise<T> {
    const hit = this.kept.get(key)
    if (
      hit &&
      (hit.answeredAt === null || this.now() - hit.answeredAt < this.ttlMs)
    ) {
      return hit.answer
    }
    const entry = { answeredAt: null as number | null, answer: ask() }
    this.kept.set(key, entry)
    entry.answer.then(
      () => {
        entry.answeredAt = this.now()
      },
      () => {
        if (this.kept.get(key) === entry) this.kept.delete(key)
      },
    )
    return entry.answer
  }
}
