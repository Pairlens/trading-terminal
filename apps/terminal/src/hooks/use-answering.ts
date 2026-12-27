// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'

import type {
  CapabilityId,
  PluginInstance,
} from '@pairlens/plugin-system/types'
import { usePairlens } from '@/lib/pairlens-provider'
import { answeringKey } from '@/lib/plugins/answering'

export type Answering = {
  /** The active plugins that serve this, in the order they are asked. */
  plugins: Array<PluginInstance>
  /**
   * What to key their answers on: it moves when one of THESE plugins does, and
   * not for every other plugin that starts. Empty when nobody serves it.
   */
  key: string
}

/**
 * Who serves a capability right now, and a key for what they answer.
 *
 * `market` is the market the question is about. Leave it out for the market
 * the terminal is on, and pass an empty string for a question about no market
 * in particular, which only the plugins that serve any of them answer.
 */
export function useAnswering(
  capability: CapabilityId,
  market?: string,
): Answering {
  const { pluginManager, pluginStateVersion } = usePairlens()
  const plugins = useMemo(
    () => pluginManager.getPluginsForCapability(capability, market),
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
    [pluginManager, pluginStateVersion, capability, market],
  )
  const key = answeringKey(plugins)
  // The list is handed out again only when somebody in it changed.
  return useMemo(() => ({ plugins, key }), [key])
}
