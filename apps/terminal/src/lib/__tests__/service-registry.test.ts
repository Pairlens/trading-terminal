// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Two charts answer to one name, and closing one must not lose the other. */
import { expect, test } from 'bun:test'

import { ServiceRegistry } from '../service-registry'

test('the last one registered answers, and the one before it when it goes', () => {
  const registry = new ServiceRegistry()
  let told = 0
  registry.onChange('chart', () => told++)
  const closeFirst = registry.register('core', 'chart', 'btc')
  const closeSecond = registry.register('core', 'chart', 'eth')
  expect(registry.get<string>('chart')).toBe('eth')
  expect(registry.getAll<string>('chart')).toEqual(['eth', 'btc'])
  closeSecond()
  expect(registry.get<string>('chart')).toBe('btc')
  closeFirst()
  expect(registry.get<string>('chart')).toBeNull()
  expect(told).toBe(4)
  closeFirst()
  expect(told).toBe(4)
})

test('registering again brings one to the front', () => {
  const registry = new ServiceRegistry()
  registry.register('core', 'chart', 'btc')
  registry.register('core', 'chart', 'eth')
  registry.register('core', 'chart', 'btc')
  expect(registry.getAll<string>('chart')).toEqual(['btc', 'eth'])
})

test('a plugin takes everything of its own with it', () => {
  const registry = new ServiceRegistry()
  registry.register('core', 'chart', 'btc')
  registry.register('core', 'chart', 'eth')
  registry.register('core', 'book', 'btc')
  registry.unregisterAll('core')
  expect(registry.getAll('chart')).toEqual([])
  expect(registry.get('book')).toBeNull()
})
