// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  chordMatchesEvent,
  labelForSerializedChord,
  parseChord,
} from '@/lib/keybindings/chord'

/** What runs a script. The code editor binds the same two keys for itself. */
const RUN = 'Mod+Enter'
const chord = parseChord(RUN)

/** `⌘↵` or `Ctrl+Enter`. */
export const RUN_KEYS = labelForSerializedChord(RUN)

/** Somebody is writing somewhere else, or a window lies over the page. */
const ELSEWHERE =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'

export function asksToRun(event: KeyboardEvent): boolean {
  if (!chord || event.defaultPrevented || event.repeat) return false
  if (!chordMatchesEvent(chord, event)) return false
  // A key can also land on the window itself, which has no `closest`.
  const at = event.target as Partial<Element> | null
  return !at?.closest?.(ELSEWHERE)
}
