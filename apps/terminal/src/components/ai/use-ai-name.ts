// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import type { PluginManifest } from '@pairlens/plugin-system'
import { AI_PROVIDER_INFO } from '@/lib/ai/provider-catalog'
import { useLocalized } from '@/lib/plugin-text'

/**
 * What to call an AI: the company or the service, not the plugin that talks
 * to it. One from the Plugin Store goes by its own title.
 */
export function useAiName(): (manifest: PluginManifest) => string {
  const { t } = useTranslation()
  const { pluginTitle } = useLocalized()
  return useCallback(
    (manifest) => {
      const info = AI_PROVIDER_INFO[manifest.id] as
        (typeof AI_PROVIDER_INFO)[string] | undefined
      if (info?.brand) return info.brand
      if (info?.local) return t('aiSwitch.localModel')
      return pluginTitle(manifest)
    },
    [t, pluginTitle],
  )
}
