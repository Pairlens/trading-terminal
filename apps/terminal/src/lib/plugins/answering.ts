// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A name for "these plugins, as they are right now", to key an answer on.
 *
 * What a plugin answers has to be asked again when somebody switches it off,
 * installs another one or saves its settings, and only then. Keying on
 * `pluginStateVersion` says a great deal more than that: it goes up for every
 * plugin of every kind, half a dozen times while the terminal starts, and each
 * time a list that nobody had touched was fetched again from the beginning.
 *
 * The number behind the id is the instance's own. The manager makes a new
 * instance each time a plugin is activated, and saving its settings is a
 * deactivation and an activation, so a new key says the plugin really changed.
 */
import type { PluginInstance } from '@pairlens/plugin-system/types'

const numbers = new WeakMap<object, number>()
let last = 0

function numberOf(plugin: object): number {
  const known = numbers.get(plugin)
  if (known !== undefined) return known
  last += 1
  numbers.set(plugin, last)
  return last
}

/** One plugin, as it is right now. */
export function answererKey(plugin: Pick<PluginInstance, 'manifest'>): string {
  return `${plugin.manifest.id}#${numberOf(plugin)}`
}

/** Several of them, in the order they are asked. Empty when there are none. */
export function answeringKey(
  plugins: ReadonlyArray<Pick<PluginInstance, 'manifest'>>,
): string {
  return plugins.map(answererKey).join(' ')
}
