// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { isFree, modelRows, priceOf } from '../model-rows'
import type { AiModel } from '@pairlens/shared/ai-models'
import type { ModelRowsInput } from '../model-rows'

const model = (id: string, more: Partial<AiModel> = {}): AiModel => ({
  id,
  name: id.toUpperCase(),
  ...more,
})

const keys = (input: Partial<ModelRowsInput> & { current: AiModel }) =>
  modelRows({
    models: [],
    state: 'ready',
    lately: [],
    query: '',
    showOlder: false,
    ...input,
  }).map((row) => row.key)

describe('a vendor’s own list', () => {
  const models = [
    model('big'),
    model('small'),
    model('old', { older: true }),
    model('ancient', { older: true }),
  ]

  test('older models are one row until they are asked for', () => {
    expect(keys({ current: models[0], models })).toEqual([
      'model:big',
      'model:small',
      'older',
    ])
    expect(keys({ current: models[0], models, showOlder: true })).toEqual([
      'model:big',
      'model:small',
      'model:old',
      'model:ancient',
    ])
  })

  test('and are there when one of them is in use', () => {
    expect(keys({ current: models[2], models })).toContain('model:old')
  })

  test('a model it does not list is still the one answering', () => {
    expect(keys({ current: model('typed-by-hand'), models })[0]).toBe(
      'model:typed-by-hand',
    )
  })

  test('the one in use stays while the list loads, and when it fails', () => {
    expect(keys({ current: models[0], state: 'loading' })).toEqual([
      'model:big',
      'loading:1',
      'loading:2',
      'loading:3',
    ])
    expect(keys({ current: models[0], state: 'failed' })).toEqual([
      'model:big',
      'failed',
    ])
  })
})

describe('a marketplace', () => {
  const models = Array.from({ length: 200 }, (_, i) =>
    model(`lab/m${i}`, { createdAt: i }),
  )

  test('what was used lately, then the newest', () => {
    const rows = keys({
      current: models[7],
      models,
      lately: ['lab/m7', 'lab/m3'],
    })
    expect(rows.slice(0, 5)).toEqual([
      'heading:lately',
      'model:lab/m7',
      'model:lab/m3',
      'heading:newest',
      'model:lab/m199',
    ])
    expect(rows.length).toBeLessThan(60)
    expect(new Set(rows).size).toBe(rows.length)
  })

  test('picking one of the newest does not move the rows', () => {
    const lately = ['lab/m3']
    const before = keys({ current: models[3], models, lately })
    const after = keys({ current: models[198], models, lately })
    expect(after).toEqual(before)
  })

  test('one that is in neither list leads', () => {
    expect(keys({ current: models[5], models })[1]).toBe('model:lab/m5')
  })

  test('the search looks at names and ids, and keeps the one in use', () => {
    expect(
      keys({ current: models[5], models, query: 'LAB m19 ' }).slice(-2),
    ).toEqual(['heading:current', 'model:lab/m5'])
    expect(keys({ current: models[5], models, query: 'nothing' })).toEqual([
      'heading:none',
    ])
  })
})

describe('priceOf', () => {
  test('reads the way a price list does', () => {
    const priced = (input: number, output: number) =>
      priceOf(model('m', { price: { input, output } }))
    expect(priced(2, 10)).toBe('$2 / $10')
    expect(priced(0.08, 1.5)).toBe('$0.08 / $1.50')
    expect(priced(0.0043, 0.01)).toBe('$0.0043 / $0.01')
    expect(priceOf(model('m'))).toBeNull()
    expect(isFree(model('m', { price: { input: 0, output: 0 } }))).toBe(true)
  })
})
