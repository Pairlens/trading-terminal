// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { CLIENT_VERSION_HEADER } from '@pairlens/shared/client-version'

import { appServerFetch, clientSurface } from '@/lib/app-server-fetch'
import { useUpdateStore } from '@/stores/update-store'

const original = globalThis.fetch
let sent: Headers
let answer: () => Response

beforeEach(() => {
  useUpdateStore.setState({ required: null })
  answer = () => Response.json({})
  globalThis.fetch = ((_input: unknown, init?: RequestInit) => {
    sent = new Headers(init?.headers)
    return Promise.resolve(answer())
  }) as typeof fetch
})
afterEach(() => {
  globalThis.fetch = original
  useUpdateStore.setState({ required: null })
})

const URL_ = 'https://api.example.com/api/user/config'
const required = () => useUpdateStore.getState().required

describe('appServerFetch', () => {
  test('says which version asks, whenever an account is involved', async () => {
    await appServerFetch(URL_, { headers: { Authorization: 'Bearer x' } })
    // `dev` here: `bun test` says it is a development build.
    expect(sent.get(CLIENT_VERSION_HEADER)).toMatch(/^dev\/\d+\.\d+\.\d+/)
    expect(sent.get('Authorization')).toBe('Bearer x')

    await appServerFetch(URL_, { method: 'POST' })
    expect(sent.has(CLIENT_VERSION_HEADER)).toBe(true)
  })

  test('a shipped build says web or desktop, a checkout says dev', () => {
    expect(clientSurface(false, false)).toBe('web')
    expect(clientSurface(false, true)).toBe('desktop')
    expect(clientSurface(true, false)).toBe('dev')
    expect(clientSurface(true, true)).toBe('dev')
  })

  // The header is not CORS-safelisted, so it would double these requests.
  test('leaves a signed-out read of public data alone', async () => {
    await appServerFetch(URL_)
    expect(sent.has(CLIENT_VERSION_HEADER)).toBe(false)
  })

  // Nor is a JSON content type, and a read has no body for it to describe.
  test('names a content type for what is written, never for a read', async () => {
    const headers = { 'Content-Type': 'application/json' }
    await appServerFetch(URL_, { headers })
    expect(sent.has('Content-Type')).toBe(false)
    await appServerFetch(URL_, { headers, method: 'POST', body: '{}' })
    expect(sent.get('Content-Type')).toBe('application/json')
  })

  test('hears "too old" and still hands the answer on', async () => {
    answer = () =>
      Response.json(
        { code: 'UPDATE_REQUIRED', minVersion: '0.11.0', message: 'Update.' },
        { status: 426 },
      )
    const response = await appServerFetch(URL_, { method: 'PUT' })
    expect(required()).toBe('0.11.0')
    expect(await response.json()).toMatchObject({ message: 'Update.' })
  })

  test('any other refusal is not an update', async () => {
    for (const [status, body] of [
      [426, 'Upgrade Required'],
      [426, JSON.stringify({ code: 'OTHER', minVersion: '9.0.0' })],
      [403, JSON.stringify({ code: 'UPDATE_REQUIRED', minVersion: '9.0.0' })],
    ] as const) {
      answer = () => new Response(body, { status })
      await appServerFetch(URL_, { method: 'PUT' })
      expect(required()).toBeNull()
    }
  })
})

// A request that goes around it neither says its version nor hears the
// refusal, and the person sees "API error: 426" instead of an update button.
test('every transport to the App Server goes through it', () => {
  const read = (path: string) =>
    readFileSync(join(import.meta.dir, '..', path), 'utf8')
  expect(read('api.ts')).toContain('await appServerFetch(input')
  expect(read('api.ts')).not.toMatch(/[^\w.]fetch\(/)
  expect(read('sync/sync-coordinator.ts')).toContain('await appServerFetch(')
  expect(read('sync/sync-coordinator.ts')).not.toMatch(/await fetch\(/)
  expect(read('auth-client.ts')).toContain('customFetchImpl: appServerFetch')
})
