// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The colour mode the page is painted in right now.
 *
 * `useTheme().resolvedTheme` is the mode that was ASKED for. next-themes puts
 * it on `<html>` in an effect, after the render that announced it, so a
 * component that measures a token while rendering reads the mode being left
 * and then has no reason to look again: the chart kept a white plot in a dark
 * terminal until the next reload.
 *
 * This reads the class itself and follows it, so by the time a component hears
 * about a mode the tokens already say the same. Use it wherever a computed
 * style goes into a canvas; anything styled with CSS does not need it.
 */
import { useSyncExternalStore } from 'react'

export type PaintedMode = 'light' | 'dark'

export function readPaintedMode(): PaintedMode {
  return document.documentElement.classList.contains('light') ? 'light' : 'dark'
}

export function subscribePaintedMode(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })
  return () => observer.disconnect()
}

/** Dark is the default theme, and what `__root` paints before anything runs. */
function readServerMode(): PaintedMode {
  return 'dark'
}

export function usePaintedMode(): PaintedMode {
  return useSyncExternalStore(
    subscribePaintedMode,
    readPaintedMode,
    readServerMode,
  )
}
