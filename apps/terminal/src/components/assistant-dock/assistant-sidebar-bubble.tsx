// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The assistant, on the nav rail ───────────────────────────────────
//
// A solid iris bubble, third from the top. The rail is 60px wide, so its line
// cannot sit beside it the way it does in the other two placements: it flies
// out to the right instead, on hover, on keyboard focus, or unprompted
// whenever the assistant is actually working or a price somebody waited for
// was reached.
//
// Those last two are the point of the whole component. A mark this small is
// easy to forget, so what happens has to announce itself without being asked,
// at least until the window is open. Open, the window does the reporting.

import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'motion/react'

import { cn } from '@pairlens/ui'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import { AssistantMark } from './assistant-mark'
import { RAIL_ITEM } from '@/components/chrome/rail-chrome'
import { ShortcutHint } from '@/components/shortcut-hints'
import { useKeybindingLabel } from '@/hooks/use-keybindings'
import { useAssistantPlacement } from '@/lib/assistant-core/placement'
import { useAssistantBubbleLabel } from '@/lib/assistant-core/use-bubble-label'
import {
  toggleAssistantFrom,
  useAssistantStore,
} from '@/stores/assistant-store'

/**
 * What the shell drops into the nav rail. Renders nothing unless the
 * user has chosen this placement, so the rail's markup does not have to
 * know the setting exists.
 */
export function AssistantSidebarBubbleItem() {
  const { t } = useTranslation()
  const [placement] = useAssistantPlacement()
  const isOpen = useAssistantStore((state) => state.isOpen)
  const { label, busy, news } = useAssistantBubbleLabel()
  const shortcut = useKeybindingLabel('general.toggleAssistant')

  if (placement !== 'sidebar') return null

  return (
    <AssistantSidebarBubble
      label={label}
      busy={busy}
      news={news}
      open={isOpen}
      openLabel={t('assistantDock.open')}
      closeLabel={t('assistantDock.close')}
      shortcut={shortcut}
      onClick={() => toggleAssistantFrom('orb')}
    />
  )
}

export type AssistantSidebarBubbleProps = {
  /** Companion line, already translated. */
  label: string
  busy: boolean
  /** The line is news, not an offer. */
  news: boolean
  open: boolean
  openLabel: string
  closeLabel: string
  /** Display label for the toggle chord, or `''` when unbound. */
  shortcut?: string
  onClick: () => void
}

export function AssistantSidebarBubble({
  label,
  busy,
  news,
  open,
  openLabel,
  closeLabel,
  shortcut,
  onClick,
}: AssistantSidebarBubbleProps) {
  // A run only announces itself out here while the window is away. Open, the
  // window is anchored right beside this rail and already carries the status,
  // so an unprompted flyout would be the same sentence twice, one of them
  // under the window.
  const announces = (busy || news) && !open

  return (
    <div className="group/assistant relative">
      <button
        type="button"
        data-assistant-bubble=""
        aria-label={
          open ? closeLabel : news ? `${openLabel}: ${label}` : openLabel
        }
        aria-expanded={open}
        className={RAIL_ITEM}
        onClick={onClick}
      >
        {/* Marked for the chat window's transform origin: the window grows out
            of the bubble, not out of the button around it. */}
        <span
          data-assistant-bubble-core=""
          className="flex transition-transform duration-200 group-hover/assistant:scale-110 motion-reduce:transform-none"
        >
          <AssistantMark busy={busy && !open} />
        </span>
        <ShortcutHint keys={shortcut ?? ''} />
      </button>

      {/* Flies out over the content rather than widening the rail, which would
          reflow every pane behind it. Never interactive: this is a line it
          says, and the click target is the bubble itself. */}
      <AnimatePresence>
        {label && !open ? (
          <motion.div
            aria-hidden
            initial={{ opacity: 0, x: -6, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -6, scale: 0.96 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={cn(
              'pointer-events-none absolute top-1/2 left-11 z-50 origin-left -translate-y-1/2',
              !announces &&
                'hidden group-focus-within/assistant:block group-hover/assistant:block',
            )}
          >
            <span className="flex h-[34px] items-center gap-2.5 rounded-[17px_17px_17px_5px] bg-field-iris pr-3 pl-3.5 text-[13px] font-semibold whitespace-nowrap text-ink shadow-lg">
              <span
                className={cn(
                  'truncate',
                  news ? 'max-w-[64ch]' : 'max-w-[34ch]',
                )}
              >
                {label}
              </span>
              {shortcut && !announces ? (
                <Kbd className="[&>kbd]:bg-ink [&>kbd]:text-white [&>kbd]:shadow-[0_2px_0_rgb(20_17_13/0.42)]">
                  {shortcut}
                </Kbd>
              ) : null}
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
