// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "See the fill", from the receipt to whichever panel lists fills.
 *
 * The receipt does not know what is on the board, and a button that leads
 * nowhere is worse than none: panels that can show a fill register here, and
 * the receipt only offers the button while one does.
 */
import { useSyncExternalStore } from 'react'

type Reveal = (orderId: string | undefined) => void

const panels = new Set<Reveal>()
const listeners = new Set<() => void>()

export function registerFillPanel(reveal: Reveal): () => void {
  panels.add(reveal)
  for (const listener of listeners) listener()
  return () => {
    panels.delete(reveal)
    for (const listener of listeners) listener()
  }
}

/** Shows an order's fill in every panel that lists fills. */
export function revealFill(orderId: string | undefined): void {
  for (const reveal of panels) reveal(orderId)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True while something on the board can show a fill. */
export function useCanRevealFill(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => panels.size > 0,
    () => false,
  )
}
