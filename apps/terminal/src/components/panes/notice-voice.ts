// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which of a board's panels carries the button.
 *
 * Four panels waiting for the same key should not draw four "Connect" buttons,
 * so the narrow ones used to say the sentence and stop, on the assumption that
 * the chart or the ticket beside them has the button. On a board without
 * either, that left a sentence and nothing to press.
 *
 * So nobody assumes. Every notice says what it is about when it appears. The
 * ones that always speak do; among the others, the first on screen speaks for
 * the rest, and only while no louder one is there.
 */
import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useSyncExternalStore,
} from 'react'

/** Whether the panel is on top of its cell, not behind another tab. */
const PaneShownContext = createContext(true)

export const PaneShownProvider = PaneShownContext.Provider

export function createNoticeRoom() {
  /** In the order they appeared. */
  const voices = new Map<string, Array<{ id: string; loud: boolean }>>()
  const listeners = new Set<() => void>()
  const tell = () => listeners.forEach((listener) => listener())

  return {
    join(about: string, id: string, loud: boolean) {
      voices.set(about, [...(voices.get(about) ?? []), { id, loud }])
      tell()
      return () => {
        const left = (voices.get(about) ?? []).filter((v) => v.id !== id)
        if (left.length > 0) voices.set(about, left)
        else voices.delete(about)
        tell()
      }
    },
    speaker(about: string): string | null {
      const here = voices.get(about) ?? []
      return (here.find((v) => v.loud) ?? here.at(0))?.id ?? null
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

const room = createNoticeRoom()

/**
 * Whether this notice should keep to its sentence. `about` is what is missing,
 * the same string for every panel one button would fix. `modest` is a panel
 * that would rather leave the button to a neighbour.
 */
export function useHushed(about: string, modest: boolean): boolean {
  const id = useId()
  const shown = useContext(PaneShownContext)

  useLayoutEffect(
    () => (shown ? room.join(about, id, !modest) : undefined),
    [about, id, modest, shown],
  )

  return useSyncExternalStore(
    room.subscribe,
    () => modest && room.speaker(about) !== id,
    () => modest,
  )
}
