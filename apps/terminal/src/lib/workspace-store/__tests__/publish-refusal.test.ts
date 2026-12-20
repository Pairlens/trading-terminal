// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { AccountTooNewError, accountTooNewFromBody } from '@/lib/api'

// The App Server refuses to publish to the Workspace Store from an account
// younger than its minimum age (48 hours by default) with this body. The share
// dialog shows `availableAt` as a date instead of "API error: 403".
const REFUSAL = {
  code: 'ACCOUNT_TOO_NEW',
  message:
    'New accounts can share workspaces to the store 48 hours after signing up.',
  error:
    'New accounts can share workspaces to the store 48 hours after signing up.',
  availableAt: Date.UTC(2026, 11, 22, 20, 43),
  minAccountAgeHours: 48,
}

describe('accountTooNewFromBody', () => {
  it('reads the server refusal into a typed error with the date', () => {
    const err = accountTooNewFromBody(403, REFUSAL)
    expect(err).toBeInstanceOf(AccountTooNewError)
    expect(err?.availableAt).toBe(REFUSAL.availableAt)
    expect(err?.message).toBe(REFUSAL.message)
    expect(err?.name).toBe('AccountTooNewError')
  })

  it('keeps the refusal when the server sends no usable date', () => {
    const err = accountTooNewFromBody(403, {
      code: 'ACCOUNT_TOO_NEW',
      availableAt: 'soon',
    })
    expect(err).toBeInstanceOf(AccountTooNewError)
    expect(err?.availableAt).toBeNull()
    expect(err?.message.length).toBeGreaterThan(0)
  })

  it('leaves every other failure to the generic error', () => {
    expect(accountTooNewFromBody(403, { error: 'Forbidden' })).toBeNull()
    expect(accountTooNewFromBody(400, REFUSAL)).toBeNull()
    expect(accountTooNewFromBody(403, null)).toBeNull()
    expect(accountTooNewFromBody(403, 'ACCOUNT_TOO_NEW')).toBeNull()
  })
})
