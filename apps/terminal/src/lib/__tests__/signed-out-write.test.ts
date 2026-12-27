// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * No write leaves the device without a session.
 *
 * Easy to break and invisible when broken: the save fails with a 401 nobody
 * shows, and the App Server sees somebody without an account trying to write.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { refuseSignedOutWrite } from '../signed-out-write'

const LIB = join(import.meta.dir, '..')

describe('refuseSignedOutWrite', () => {
  test('a write without a session is answered 401', async () => {
    for (const method of ['PUT', 'POST', 'DELETE', 'PATCH', 'put']) {
      const response = refuseSignedOutWrite(method, new Headers())
      expect(response?.status).toBe(401)
      expect(await response?.json()).toEqual({ error: 'Unauthorized' })
    }
  })

  test('a write with a session is sent', () => {
    const headers = new Headers({ Authorization: 'Bearer token' })
    expect(refuseSignedOutWrite('PUT', headers)).toBeNull()
  })

  test('reads are sent either way: most of what they fetch is public', () => {
    expect(refuseSignedOutWrite(undefined, new Headers())).toBeNull()
    expect(refuseSignedOutWrite('GET', new Headers())).toBeNull()
    expect(refuseSignedOutWrite('head', new Headers())).toBeNull()
  })
})

// Read from the source: sibling suites replace `@/lib/api` for the whole
// process, so importing it here would test their stand-in.
describe('both transports ask first', () => {
  const body = (file: string, from: string): string => {
    const source = readFileSync(join(LIB, file), 'utf8')
    const start = source.indexOf(from)
    expect(start).toBeGreaterThan(-1)
    return source.slice(start, source.indexOf('\n}\n', start))
  }

  test.each([
    [
      'api.ts',
      'export async function authFetch(',
      'if (refused) return refused',
    ],
    // The sync only runs for somebody who is signed in, so no session means
    // that it could not be read, and it tries again.
    [
      'sync/sync-coordinator.ts',
      'private async fetch(path: string',
      'if (!token) throw new OutOfReach(',
    ],
  ])('%s', (file, from, asking) => {
    const transport = body(file, from)
    const asks = transport.indexOf(asking)
    const sends = transport.search(/await (?:fetch|appServerFetch)\(/)
    expect(asks).toBeGreaterThan(-1)
    expect(sends).toBeGreaterThan(asks)
  })
})
