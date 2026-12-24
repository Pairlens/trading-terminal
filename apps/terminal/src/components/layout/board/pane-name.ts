// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PaneInstance } from '@/lib/layout/types'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { localizedText } from '@/lib/plugin-text'

/**
 * What a pane type is called. Third-party panes carry their name inline (they
 * cannot add a catalog key), so the key falls back to it rather than printing
 * itself.
 */
export function usePaneName(): (type: string) => string {
  const { t } = useTranslation()
  const registry = usePaneRegistry()
  return useCallback(
    (type) => {
      const def = registry.getDefinition(type)
      return def
        ? t(def.labelKey, { defaultValue: localizedText(def.label) ?? type })
        : type
    },
    [registry, t],
  )
}

let pen: CanvasRenderingContext2D | null = null

function widthOf(text: string): number {
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return text.length * 7
  // The same letters a name is set in: 13px, medium.
  pen.font = `500 13px ${getComputedStyle(document.body).fontFamily}`
  return Math.ceil(pen.measureText(text).width)
}

/** How wide each name is, so a row can be laid out before it is drawn. */
export function useLetters(
  panes: ReadonlyArray<PaneInstance>,
  nameOf: (type: string) => string,
): ReadonlyMap<string, number> {
  const [font, setFont] = useState(0)
  useEffect(() => {
    let here = true
    void document.fonts.ready.then(() => here && setFont((n) => n + 1))
    return () => {
      here = false
    }
  }, [])

  const names = panes.map((pane) => `${pane.id}\n${nameOf(pane.type)}`)
  const key = names.join('\n\n')
  return useMemo(() => {
    void font
    return new Map(
      key
        .split('\n\n')
        .filter(Boolean)
        .map((entry) => {
          const [id, name] = entry.split('\n')
          return [id, widthOf(name)]
        }),
    )
  }, [key, font])
}
