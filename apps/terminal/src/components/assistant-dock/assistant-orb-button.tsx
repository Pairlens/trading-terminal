// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The assistant while its window is away, for the two placements that are not
 * the rail: a solid bubble saying what it could do here, one click target.
 *
 * It says what a run is doing while one is in flight, so a collapsed
 * assistant that is working can be read from the other side of a board. Once
 * the window is open it only offers to put the window away again.
 *
 * Purely presentational. Every string arrives translated from the caller, and
 * the parent owns placement (this component never positions itself).
 */
import { AnimatePresence, motion } from 'motion/react'

import { AssistantMark } from './assistant-mark'
import { ShortcutHint } from '@/components/shortcut-hints'

export type AssistantOrbButtonProps = {
  /** Companion line. Already translated by the caller. */
  label: string
  /** true while a run is in flight, so the orb animates and the label shimmers. */
  busy: boolean
  /** true when the chat window is open (button becomes a "minimize" affordance). */
  open: boolean
  /** Accessible name while the window is closed. Already translated. */
  openLabel: string
  /** Accessible name while the window is open. Already translated. */
  closeLabel: string
  /** Display label for the toggle chord, or `''` when unbound. */
  shortcut?: string
  onClick: () => void
}

export function AssistantOrbButton({
  label,
  busy,
  open,
  openLabel,
  closeLabel,
  shortcut,
  onClick,
}: AssistantOrbButtonProps) {
  // The label changes as the user moves around the terminal, so the key carries
  // the text itself: a new companion line cross-fades instead of swapping.
  return (
    <button
      type="button"
      data-assistant-orb=""
      data-busy={busy && !open ? '' : undefined}
      aria-expanded={open}
      aria-label={open ? closeLabel : openLabel}
      onClick={onClick}
      className="flex h-10 cursor-pointer items-center gap-2.5 rounded-[20px_20px_5px_20px] bg-field-iris pr-1.5 pl-4 text-[13px] font-semibold text-ink transition-transform active:translate-y-px"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={label}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="block max-w-[26ch] min-w-0 truncate"
        >
          {label}
        </motion.span>
      </AnimatePresence>

      {/* Marked so the chat window can grow out of the bubble rather than
          out of the middle of the words beside it. */}
      <span data-assistant-orb-core="" className="flex shrink-0">
        <AssistantMark
          size={28}
          busy={busy && !open}
          className="bg-ink text-field-iris"
        />
      </span>
      {/* Invisible until a modifier is held, so the bubble stays a label and
          a mark and the chord is still there to be found. */}
      <ShortcutHint keys={shortcut ?? ''} />
    </button>
  )
}
