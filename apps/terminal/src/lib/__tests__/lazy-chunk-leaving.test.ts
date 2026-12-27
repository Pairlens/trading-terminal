// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  afterAll,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from 'bun:test'

const GONE = 'Importing a module script failed.'

/** A page: what it listens to, and how often it was reloaded. */
class Page extends EventTarget {
  reloads = 0
  location = { reload: () => void this.reloads++ }
}

const globals = globalThis as { window?: unknown; sessionStorage?: unknown }
const before = {
  window: globals.window,
  sessionStorage: globals.sessionStorage,
}
const page = new Page()
const session = new Map<string, string>()
globals.window = page
globals.sessionStorage = {
  getItem: (key: string) => session.get(key) ?? null,
  setItem: (key: string, value: string) => session.set(key, value),
}

const { importChunk, initChunkRecovery } = await import('@/lib/lazy-chunk')
initChunkRecovery()

afterAll(() => {
  setSystemTime()
  globals.window = before.window
  globals.sessionStorage = before.sessionStorage
})

beforeEach(() => {
  setSystemTime()
  session.clear()
  page.reloads = 0
  page.dispatchEvent(new Event('pageshow'))
})

const preloadFails = () => {
  const event = new Event('vite:preloadError', { cancelable: true })
  page.dispatchEvent(event)
  return event
}

describe('a chunk that does not load', () => {
  test('reloads a page that somebody is on', () => {
    expect(preloadFails().defaultPrevented).toBe(true)
    expect(page.reloads).toBe(1)
  })

  test('does not bring somebody back who is leaving', () => {
    page.dispatchEvent(new Event('beforeunload'))
    expect(preloadFails().defaultPrevented).toBe(false)
    expect(page.reloads).toBe(0)
  })

  test('reloads again once it is clear that they stayed', () => {
    page.dispatchEvent(new Event('beforeunload'))
    setSystemTime(new Date(Date.now() + 11_000))
    preloadFails()
    expect(page.reloads).toBe(1)
  })

  test('is asked for again, without an error, when they stayed', async () => {
    let asked = 0
    page.dispatchEvent(new Event('beforeunload'))
    const chunk = importChunk(() => {
      asked++
      return asked === 1
        ? Promise.reject(new Error(GONE))
        : Promise.resolve('here')
    })
    await new Promise((done) => setTimeout(done, 700))
    expect(asked).toBe(1)

    setSystemTime(new Date(Date.now() + 11_000))
    expect(await chunk).toBe('here')
    expect(page.reloads).toBe(0)
  })

  test('says nothing while they leave during the second try', async () => {
    let settled = false
    let asked = 0
    const chunk = importChunk(() => {
      asked++
      if (asked === 3) return Promise.resolve('here')
      if (asked === 2) page.dispatchEvent(new Event('beforeunload'))
      return Promise.reject(new Error(GONE))
    }).finally(() => (settled = true))
    await new Promise((done) => setTimeout(done, 900))
    expect(asked).toBe(2)
    expect(settled).toBe(false)
    expect(page.reloads).toBe(0)

    page.dispatchEvent(new Event('pageshow'))
    expect(await chunk).toBe('here')
  })
})
