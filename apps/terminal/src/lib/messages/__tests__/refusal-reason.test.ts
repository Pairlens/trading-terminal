// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { refusalReason } from '../refusal-reason'

describe('why a venue refused', () => {
  const cases: Array<[string, string, string]> = [
    [
      'OKX, the reason inside the order, not "All operations failed"',
      'okx {"code":"1","data":[{"clOrdId":"","ordId":"","sCode":"51008","sMsg":"Order failed. Insufficient USDT balance in account.","tag":""}],"inTime":"1","msg":"All operations failed","outTime":"2"}',
      'Order failed. Insufficient USDT balance in account (51008)',
    ],
    [
      'Binance',
      'binance {"code":-2010,"msg":"Account has insufficient balance for requested action."}',
      'Account has insufficient balance for requested action (-2010)',
    ],
    [
      'ByBit',
      'bybit {"retCode":170131,"retMsg":"Insufficient balance.","result":{},"retExtInfo":{},"time":1}',
      'Insufficient balance (170131)',
    ],
    [
      'Kraken',
      'kraken {"error":["EOrder:Insufficient funds"]}',
      'Insufficient funds',
    ],
    [
      'Gate',
      'gate {"label":"BALANCE_NOT_ENOUGH","message":"Not enough balance"}',
      'Not enough balance (BALANCE_NOT_ENOUGH)',
    ],
    [
      'HTX',
      'htx {"status":"error","err-code":"order-limitorder-amount-min-error","err-msg":"limit order amount error, min: `0.001`","data":null}',
      'Limit order amount error, min: `0.001` (order-limitorder-amount-min-error)',
    ],
    [
      'Bitfinex',
      'bitfinex ["error",10001,"Invalid order: not enough exchange balance"]',
      'Invalid order: not enough exchange balance (10001)',
    ],
    [
      'Upbit',
      'upbit {"error":{"name":"insufficient_funds_bid","message":"Not enough KRW"}}',
      'Not enough KRW',
    ],
    [
      'Coinbase',
      'coinbase {"success":false,"error_response":{"error":"INSUFFICIENT_FUND","message":"Insufficient balance in source account","error_details":""}}',
      'Insufficient balance in source account',
    ],
  ]
  for (const [name, raw, said] of cases) {
    test(name, () => expect(refusalReason(raw)).toBe(said))
  }

  test('advice after the answer stays', () => {
    expect(
      refusalReason('bybit {"retCode":10005,"retMsg":"No"}; Check the key.'),
    ).toBe('No (10005). Check the key.')
  })

  test('what it cannot read comes out as it came', () => {
    for (const raw of [
      'Insufficient balance',
      'okx {"code":"1"',
      'okx {"code":"0","msg":""}',
      'Kraken has no paper trading environment [yet]',
    ]) {
      expect(refusalReason(raw)).toBe(raw)
    }
  })
})
