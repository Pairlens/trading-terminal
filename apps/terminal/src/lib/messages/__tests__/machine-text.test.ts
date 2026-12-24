// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { isMachineText } from '../machine-text'

describe('an error nobody can read', () => {
  test.each([
    'binanceusdm GET https://fapi.binance.com/fapi/v1/exchangeInfo fetch failed',
    'okx {"code":"50011","msg":"Too Many Requests"}',
    'TypeError: Failed to fetch',
    'connect ECONNREFUSED 127.0.0.1:443',
    'NetworkError when attempting to fetch resource.',
    'Error:',
    '',
  ])('%p is replaced', (message) => {
    expect(isMachineText(message)).toBe(true)
  })

  test.each([
    'KuCoin Futures serves one funding rate per request, so a contract list is required',
    'Binance Futures is not available in your region.',
    'This key cannot read positions. Turn on read permission.',
    'GeckoTerminal is busy. Trying again in a minute.',
  ])('%p stays', (message) => {
    expect(isMachineText(message)).toBe(false)
  })
})
