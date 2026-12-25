// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Nothing is left out of the nightly run without somebody saying so.
 *
 * The run used to check ten exchanges out of twenty-one, and the other eleven
 * were missing from the list rather than from anybody's decision. A new
 * connector is either in one of its tables or in `NOT_CHECKED` with the reason.
 */
import { expect, it } from 'bun:test'

import * as bundled from '../../index'
import * as evm from '../../evm-dex-connector'
import { LIVE_DRIVERS } from './drivers'
import { LIVE_SOURCES, NOT_CHECKED } from './sources'
import type { PluginManifest } from '@pairlens/plugin-system/types'

function isManifest(value: unknown): value is PluginManifest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'capabilities' in value &&
    Array.isArray(value.capabilities)
  )
}

/** Whatever answers with prices or takes an order. A list of names is neither. */
const MARKET = /^(market-data:(?!discovery)|trading:|rpc:)/

const plugins = [...Object.values(bundled), ...Object.values(evm)]
  .filter(isManifest)
  .filter(({ capabilities }) => capabilities.some(({ id }) => MARKET.test(id)))
  .map(({ id }) => id)

it('knows every plugin that reads a market', () => {
  const known = new Set([
    ...LIVE_DRIVERS.map((driver) => driver.pluginId),
    ...LIVE_SOURCES.map((source) => source.pluginId),
    ...Object.keys(NOT_CHECKED),
  ])
  expect(plugins.length).toBeGreaterThan(30)
  expect([...new Set(plugins)].filter((id) => !known.has(id))).toEqual([])
})

it('has no reason written down for a plugin that is gone', () => {
  expect(
    Object.keys(NOT_CHECKED).filter((id) => !plugins.includes(id)),
  ).toEqual([])
})
