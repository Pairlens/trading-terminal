// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PaneInstance } from '@/lib/layout/types'
import type { TabFace } from '@/lib/web-panel/face'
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

/** Names measured before. The same few dozen come back on every page. */
const measured = new Map<string, number>()
/** Until the real letters are in, names are measured in a stand-in. */
let lettersIn = false

function widthOf(text: string): number {
  const known = measured.get(text)
  if (known !== undefined) return known
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return text.length * 7
  // The same letters a name is set in: 13px, medium.
  pen.font = `500 13px ${getComputedStyle(document.body).fontFamily}`
  const width = Math.ceil(pen.measureText(text).width)
  measured.set(text, width)
  return width
}

/** A page can have a title as long as it likes. */
const LONGEST = 150
/** A page's own icon, and the air after it. */
const ICON = 23

/** How wide each name is, so a row can be laid out before it is drawn. */
export function useLetters(
  panes: ReadonlyArray<PaneInstance>,
  nameOf: (type: string) => string,
  faces: ReadonlyMap<string, TabFace>,
): ReadonlyMap<string, number> {
  const [font, setFont] = useState(0)
  useEffect(() => {
    if (lettersIn) return
    let here = true
    void document.fonts.ready.then(() => {
      if (!lettersIn) measured.clear()
      lettersIn = true
      if (here) setFont((n) => n + 1)
    })
    return () => {
      here = false
    }
  }, [])

  const names = panes.map((pane) => {
    const face = faces.get(pane.id)
    return `${pane.id}\n${face?.name ?? nameOf(pane.type)}\n${face?.url ? ICON : 0}`
  })
  const key = names.join('\n\n')
  return useMemo(() => {
    void font
    return new Map(
      key
        .split('\n\n')
        .filter(Boolean)
        .map((entry) => {
          const [id, name, icon] = entry.split('\n')
          return [id, Math.min(widthOf(name), LONGEST) + Number(icon)]
        }),
    )
  }, [key, font])
}
