// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a panel is called and what it does, in the reader's language.
 *
 * For the places that talk about panels without being a board: a desk in the
 * store, a plugin's page. A panel whose plugin is not installed still has its
 * name, from the bundled manifests.
 */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { paneMeta } from '@/lib/workspace-store/dependency-analysis'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { useLocalized } from '@/lib/plugin-text'

export type PaneNames = (type: string) => { name: string; description: string }

export function usePaneNames(): PaneNames {
  const { t } = useTranslation()
  const { localizedText } = useLocalized()
  const defs = usePaneRegistry().getDefinitions()

  return useCallback(
    (type) => {
      const def = defs[type]
      if (!def) return { name: paneMeta(type)?.label ?? type, description: '' }
      const described = localizedText(def.description) ?? ''
      return {
        name: t(def.labelKey, {
          defaultValue: localizedText(def.label) ?? type,
        }),
        description: def.descriptionKey
          ? t(def.descriptionKey, { defaultValue: described })
          : described,
      }
    },
    [defs, localizedText, t],
  )
}
