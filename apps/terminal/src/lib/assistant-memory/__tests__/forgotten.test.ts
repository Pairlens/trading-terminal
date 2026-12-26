// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { bringBack, forgetForNow, useForgotten } from '../forgotten'
import { NO_MEMORY, keep } from '../memory'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'

const { change } = useAssistantMemoryStore.getState()
const texts = () => storedMemory().items.map(({ text }) => text)
const idOf = (text: string) =>
  storedMemory().items.find((item) => item.text === text)?.id ?? ''

beforeEach(() => {
  change(() =>
    ['One', 'Two', 'Three'].reduce(
      (memory, text) => keep(memory, { kind: 'rule', text }, 1),
      NO_MEMORY,
    ),
  )
})
afterEach(() => {
  bringBack()
  change(() => NO_MEMORY)
})

test('gone at once, and back in its place', () => {
  forgetForNow([idOf('Two')])
  expect(texts()).toEqual(['One', 'Three'])
  expect(useForgotten.getState().last?.items).toHaveLength(1)
  bringBack()
  expect(texts()).toEqual(['One', 'Two', 'Three'])
  expect(useForgotten.getState().last).toBeNull()
})

test('only the last one can come back', () => {
  forgetForNow([idOf('One')])
  forgetForNow([idOf('Three')])
  bringBack()
  bringBack()
  expect(texts()).toEqual(['Two', 'Three'])
})

test('nothing to forget leaves the last one where it is', () => {
  forgetForNow([idOf('One')])
  forgetForNow(['nope'])
  expect(useForgotten.getState().last?.items[0]?.text).toBe('One')
})
