// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { redactSecrets } from '../redact-secrets'

const KEY = 'a-key-that-is-long-enough'

describe('redactSecrets', () => {
  it('scrubs credential material out of a venue error message', () => {
    const message = redactSecrets(`rejected for key ${KEY} sig`, {
      apiKey: KEY,
      apiSecret: 'the-other-half-of-it',
    })
    expect(message).not.toContain(KEY)
    expect(message).toContain('***')
  })
})
