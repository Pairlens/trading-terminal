// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A live bot waits to be armed again after a restart. A second window is not a
 * restart: it opens onto bots that run, and hears of every change to them.
 */
import { afterAll, beforeAll, expect, it } from 'bun:test'
import { DEFAULT_GUARDS, DEFAULT_SIZING, useBotsStore } from '../bots-store'
import type { BotDefinition } from '../bots-store'
import { emitHydrate, onWrite } from '@/lib/sync/sync-channel'

const bot = (id: string, more: Partial<BotDefinition>): BotDefinition => ({
  id,
  name: id,
  scriptId: 'script',
  params: {},
  market: 'okx',
  pair: 'BTC-USDT',
  timeframe: '1h',
  mode: 'paper',
  sizing: DEFAULT_SIZING,
  guards: DEFAULT_GUARDS,
  enabled: true,
  createdAt: 1,
  updatedAt: 1,
  ...more,
})
const LIVE = bot('live', { mode: 'live' })
const PAPER = bot('paper', {})

/** Which bots are on, here and in what the other windows were last told. */
const on = (bots: Array<BotDefinition>) =>
  bots.filter((b) => b.enabled).map((b) => b.id)
let told: Array<BotDefinition> = []
let stop = () => {}
const before = useBotsStore.getState()

beforeAll(() => {
  stop = onWrite((key, value) => {
    if (key === 'bots') told = value as Array<BotDefinition>
  })
})
afterAll(() => {
  stop()
  useBotsStore.setState(before)
})

it('leaves a live bot on that another window armed', () => {
  emitHydrate('bots', [LIVE, PAPER])
  expect(on(useBotsStore.getState().bots)).toEqual(['live', 'paper'])
})

it('does not switch it off with a change to another bot', () => {
  emitHydrate('bots', [LIVE, PAPER])
  useBotsStore.getState().updateBot('paper', { name: 'renamed' })
  expect(on(told)).toEqual(['live', 'paper'])
})

it('makes live bots wait after a restart, and only then', () => {
  emitHydrate('bots', [LIVE, PAPER])
  useBotsStore.getState().holdAfterRestart()
  expect(on(told)).toEqual(['paper'])
  expect(useBotsStore.getState().bots[0].needsRearm).toBe(true)

  // Armed again. Whatever starts the bots a second time leaves it alone.
  useBotsStore.getState().setEnabled('live', true)
  useBotsStore.getState().holdAfterRestart()
  expect(on(useBotsStore.getState().bots)).toEqual(['live', 'paper'])
})
