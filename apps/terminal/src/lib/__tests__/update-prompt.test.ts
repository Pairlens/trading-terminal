// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'

import { answer, hush, useMessagesStore } from '@/lib/messages'
import {
  SNOOZE_MS,
  UPDATE_MESSAGE,
  askForMandatoryUpdate,
  recommendUpdate,
  sayUpdateFailed,
} from '@/lib/update-prompt'

const HOUR = 60 * 60 * 1000

const store = new Map<string, string>()
const realStorage = globalThis.localStorage

const shown = () =>
  useMessagesStore
    .getState()
    .messages.find((m) => m.id === UPDATE_MESSAGE && !m.leaving)

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2027-01-04T09:00:00Z') })
  store.clear()
  globalThis.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  } as Storage
  useMessagesStore.setState({ messages: [] })
})
afterEach(() => {
  jest.useRealTimers()
  globalThis.localStorage = realStorage
  useMessagesStore.setState({ messages: [] })
})

const offer = (asked = false, accept = () => {}) =>
  recommendUpdate({ version: '0.11.0', accept, asked })

describe('a recommended update', () => {
  test('waits, and does not push in front', () => {
    offer()
    expect(shown()).toMatchObject({ stays: true })
    expect(shown()?.needsYou).toBeUndefined()
  })

  test('closing it means not today, whatever comes out meanwhile', () => {
    offer()
    hush(UPDATE_MESSAGE, 'closed')
    offer()
    expect(shown()).toBeUndefined()

    jest.setSystemTime(Date.now() + SNOOZE_MS - 1000)
    recommendUpdate({ version: '0.12.0', accept: () => {} })
    expect(shown()).toBeUndefined()

    jest.setSystemTime(Date.now() + 2000)
    offer()
    expect(shown()).toBeDefined()
  })

  test('a swipe on the phone is a close', () => {
    offer()
    hush(UPDATE_MESSAGE, 'swiped')
    offer()
    expect(shown()).toBeUndefined()
  })

  test('asking by hand always answers', () => {
    offer()
    hush(UPDATE_MESSAGE, 'closed')
    offer(true)
    expect(shown()).toBeDefined()
  })

  test('accepting it is not a close', () => {
    let accepted = 0
    offer(false, () => accepted++)
    answer(UPDATE_MESSAGE, shown()!.actions[0])
    expect(accepted).toBe(1)
    offer()
    expect(shown()).toBeDefined()
  })

  test('a clock that was set back does not silence it for months', () => {
    offer()
    hush(UPDATE_MESSAGE, 'closed')
    jest.setSystemTime(Date.now() - 90 * 24 * HOUR)
    offer()
    expect(shown()).toBeDefined()
  })
})

describe('a mandatory update', () => {
  test('takes the place of the recommended one, snoozed or not', () => {
    offer()
    const stop = askForMandatoryUpdate()
    expect(shown()).toMatchObject({ needsYou: true, stays: true })
    offer()
    expect(shown()).toMatchObject({ needsYou: true })
    stop()
  })

  test('can be closed, and comes back within the hour', () => {
    const stop = askForMandatoryUpdate()
    hush(UPDATE_MESSAGE, 'closed')
    expect(shown()).toBeUndefined()
    jest.advanceTimersByTime(HOUR - 1000)
    expect(shown()).toBeUndefined()
    jest.advanceTimersByTime(2000)
    expect(shown()).toMatchObject({ needsYou: true })
    stop()
  })

  test('stays on screen, busy, while the new version is being found', async () => {
    const realFetch = globalThis.fetch
    const looking = new Promise<void>((resolve) => {
      globalThis.fetch = (() => {
        resolve()
        return new Promise(() => {})
      }) as unknown as typeof fetch
    })
    const stop = askForMandatoryUpdate()
    answer(UPDATE_MESSAGE, shown()!.actions[0])
    await looking
    globalThis.fetch = realFetch
    expect(shown()).toMatchObject({ needsYou: true, actions: [] })
    stop()
  })

  test('leaves how the last try went on screen', () => {
    const stop = askForMandatoryUpdate()
    sayUpdateFailed(new Error('signature mismatch'))
    const { revision } = shown()!
    jest.advanceTimersByTime(HOUR + 1000)
    expect(shown()?.revision).toBe(revision)
    stop()
  })

  test('goes away once the account works again', () => {
    const stop = askForMandatoryUpdate()
    stop()
    expect(shown()).toBeUndefined()
    jest.advanceTimersByTime(3 * HOUR)
    expect(shown()).toBeUndefined()
    offer()
    expect(shown()).toBeDefined()
  })
})
