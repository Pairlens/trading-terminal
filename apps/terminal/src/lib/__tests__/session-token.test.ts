// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  SESSION_TOKEN_TTL_MS,
  createSessionTokenCache,
} from '@/lib/session-token'

/** A browser and a server that can be told what to say. */
function stage(first: { held?: string; answer?: string | null | Error } = {}) {
  const state = {
    held: first.held ?? '',
    answer: first.answer ?? null,
    clock: 0,
    asked: 0,
  }
  const cache = createSessionTokenCache({
    heldToken: () => state.held,
    ask: async () => {
      state.asked += 1
      const { answer } = state
      await Promise.resolve()
      if (answer instanceof Error) throw answer
      return answer
    },
    now: () => state.clock,
  })
  return { state, cache }
}

describe('the session token', () => {
  test('"nobody is signed in" is remembered', async () => {
    const { state, cache } = stage()
    expect(await cache.get()).toBeNull()
    expect(await cache.get()).toBeNull()
    expect(await cache.get()).toBeNull()
    expect(state.asked).toBe(1)
  })

  test('callers at the same moment share one question', async () => {
    const { state, cache } = stage({ held: 'a', answer: 'session' })
    const answers = await Promise.all([cache.get(), cache.get(), cache.get()])
    expect(answers).toEqual(['session', 'session', 'session'])
    expect(state.asked).toBe(1)
  })

  test('signing in is noticed at once', async () => {
    const { state, cache } = stage()
    expect(await cache.get()).toBeNull()
    state.held = 'fresh'
    state.answer = 'session'
    expect(await cache.get()).toBe('session')
  })

  test('signing in while "nobody" is on its way is noticed too', async () => {
    const { state, cache } = stage()
    const early = cache.get()
    state.held = 'fresh'
    state.answer = 'session'
    expect(await early).toBeNull()
    expect(await cache.get()).toBe('session')
  })

  test('signing out is noticed at once', async () => {
    const { state, cache } = stage({ held: 'a', answer: 'session' })
    expect(await cache.get()).toBe('session')
    state.held = ''
    state.answer = null
    expect(await cache.get()).toBeNull()
  })

  test('a token the answer renewed does not cost a second question', async () => {
    const held = { token: 'old' }
    let asked = 0
    const cache = createSessionTokenCache({
      heldToken: () => held.token,
      ask: () => {
        asked += 1
        held.token = 'renewed'
        return Promise.resolve('session')
      },
    })
    await cache.get()
    await cache.get()
    expect(asked).toBe(1)
  })

  test('a server that could not say is asked again', async () => {
    const { state, cache } = stage({ answer: new Error('502') })
    expect(await cache.get()).toBeNull()
    state.answer = 'session'
    expect(await cache.get()).toBe('session')
    expect(state.asked).toBe(2)
  })

  test('an answer lasts a minute', async () => {
    const { state, cache } = stage()
    await cache.get()
    state.clock = SESSION_TOKEN_TTL_MS - 1
    await cache.get()
    expect(state.asked).toBe(1)
    state.clock = SESSION_TOKEN_TTL_MS
    await cache.get()
    expect(state.asked).toBe(2)
  })

  test('clearing forgets the answer that is still on its way', async () => {
    const { state, cache } = stage({ held: 'a', answer: 'session' })
    const early = cache.get()
    cache.clear()
    await early
    await cache.get()
    expect(state.asked).toBe(2)
  })
})
