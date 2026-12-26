// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { effortFor, nearestEffort } from '../ai-models'

describe('nearestEffort', () => {
  test('keeps the level when the model has it', () => {
    expect(nearestEffort('high', ['low', 'medium', 'high'])).toBe('high')
  })

  test('otherwise the closest, and the cheaper one when two are as close', () => {
    expect(nearestEffort('max', ['low', 'medium', 'high'])).toBe('high')
    expect(nearestEffort('none', ['low', 'medium', 'high'])).toBe('low')
    expect(nearestEffort('medium', ['none', 'low', 'high', 'max'])).toBe('low')
  })

  test('a model with no levels has no nearest one', () => {
    expect(nearestEffort('high', [])).toBeNull()
  })
})

describe('effortFor', () => {
  test('what was picked, else what the model starts on, else the middle', () => {
    const efforts = ['low' as const, 'medium' as const, 'high' as const]
    expect(effortFor({ efforts, defaultEffort: 'high' }, 'low')).toBe('low')
    expect(effortFor({ efforts, defaultEffort: 'high' })).toBe('high')
    expect(effortFor({ efforts })).toBe('medium')
  })

  test('nothing is sent to a model with no setting', () => {
    expect(effortFor({}, 'high')).toBeNull()
  })
})
