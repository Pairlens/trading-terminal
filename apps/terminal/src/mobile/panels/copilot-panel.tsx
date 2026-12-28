// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Assistant, design screen 5. The biggest reuse win in the mobile build.
 *
 * This file mounts `AssistantConversation`, the exact chat the desktop dock
 * mounts: one agentic loop, one history, one persona, the order confirm cards
 * and the `ask_user` question cards all come along. The phone gets no dock,
 * because there is no room for a floating window over a chart, so this tab IS
 * the mount. `_terminal.tsx` renders the dock only on desktop, so the two can
 * never both be live and answer the same user twice.
 *
 * It takes no props. The chart the assistant draws on is resolved through the
 * ServiceRegistry (`lib/assistant-core/chart-service.ts`), published on the
 * phone by `chart/mobile-chart-service.tsx`, because the desktop's `ChartPane`
 * is never mounted here. That indirection is what lets `addDrawing` land on the
 * live chart under the sheet rather than on a detached instance, and it is
 * still the whole reason the chart never unmounts.
 *
 * Five things are mobile's own, all of them local to this file and its CSS:
 *
 *  1. **Enter must not send.** On a phone keyboard, Return is how you write a
 *     second line; the send button is how you send. The shared composer
 *     (`CopilotInput`, which `AssistantConversation` renders) binds Enter to
 *     submit, so a capture-phase listener swallows the plain-Enter keydown
 *     before the textarea's own handler sees it. The shared component is not
 *     edited and not forked.
 *  2. **16px text in every field, pinned.** iOS Safari zooms the viewport when
 *     a focused field is under 16px, which would break the sheet's geometry on
 *     the one screen where the keyboard is guaranteed to open. The shared
 *     `Textarea` happens to be 16px below `md` today; `.pl-copilot-mobile` in
 *     mobile.css pins it there rather than depending on that, and pins it for
 *     `input` and `contenteditable` too, so the composer is free to change
 *     shape without the rule having to be rediscovered.
 *  3. **The composer rides above the keyboard.** It is the last child of the
 *     panel's own flex column, so pinning it needs no sticky positioning.
 *     `interactive-widget=resizes-content` (the viewport meta) shrinks the
 *     layout viewport, the sheet's `bottom: 0` follows the keyboard up, and the
 *     composer comes with it.
 *  4. **The signed-out gate is compact.** Only in a build with hosted AI
 *     switched on: `AuthRequiredPrompt` is drawn for a desktop pane, and in a
 *     phone's panel its nested padding pushed the privacy note under the tab
 *     bar. Collapsed from here rather than in the shared component.
 *
 * The page is the assistant's own colour until something has been asked, like
 * the window on the desktop, and the ground of the sheets after that. The
 * layer behind it stays iris either way: on the way in you go through the
 * bubble, and the conversation is what you find inside.
 *
 * What the phone does mount above the conversation is one row: who answers,
 * the earlier conversations, a new one. History opens over this panel. Persona
 * stays a desktop control and stays read from the stored preference.
 */
import { memo, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'

import { useMobileNav } from '../mobile-focus-context'
import { useMobileResearchShell } from '../lib/use-research-shell'
import { PRESS } from '../primitives/press'
import { ResearchButton, ResearchRow } from './research-entry'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { AiSwitcher } from '@/components/ai/use-ai-switcher'
import type { AssistantConversationMode } from '@/components/assistant-dock/assistant-conversation'
import { AssistantConversation } from '@/components/assistant-dock/assistant-conversation'
import { AiProviderChip } from '@/components/ai/ai-provider-chip'
import { ResearchShellContext } from '@/components/research-page/shell'
import { useAiSwitcher } from '@/components/ai/use-ai-switcher'
import { AssistantConversationList } from '@/components/assistant-dock/assistant-conversation-list'
import { HistoryChip } from '@/components/assistant-dock/history-chip'
import { sawIdeaNews } from '@/components/assistant-memory/blank-page'
import { MemoryList } from '@/components/assistant-memory/memory-list'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'
import { askAssistant, useAssistantStore } from '@/stores/assistant-store'
import { track } from '@/lib/analytics-events'

export default memo(function MobileAssistantPanel() {
  /**
   * Capture phase, so this runs before the composer's own bubble-phase
   * handler and `stopPropagation` keeps that handler from ever firing. No
   * `preventDefault`: the newline is exactly what we want the key to do.
   * Shift+Enter and an IME's composition Enter are left alone, matching the
   * desktop semantics for everything except the plain key.
   */
  const swallowEnter = useCallback((event: ReactKeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    if (event.nativeEvent.isComposing) return
    const target = event.target as HTMLElement | null
    if (target?.tagName !== 'TEXTAREA') return
    event.stopPropagation()
  }, [])

  const [historyOpen, setHistoryOpen] = useState(false)
  const [mode, setMode] = useState<AssistantConversationMode>('blank')
  const switcher = useAiSwitcher()
  const visible = useMobileNav().activeTab === 'copilot'
  const knows = useAssistantStore((state) => state.knows)
  const hideMemory = useAssistantStore((state) => state.hideMemory)
  const create = useAssistantConversationsStore((state) => state.create)
  const conversationCount = useAssistantConversationsStore(
    (state) => state.conversations.length,
  )
  const research = useMobileResearchShell()
  // A question from another screen is not to come up behind the list.
  const asked = useAssistantStore((state) => state.seed !== null)
  useEffect(() => {
    if (asked) setHistoryOpen(false)
  }, [asked])
  const startNew = () => {
    setHistoryOpen(false)
    // An empty thread is a new conversation already.
    if (mode === 'blank') {
      sawIdeaNews()
      return
    }
    create()
    track('assistant_conversation_action', {
      action: 'created',
      count: conversationCount + 1,
      surface: 'mobile',
    })
  }

  return (
    <div
      className="assistant pl-copilot-mobile relative flex h-full min-h-0 flex-col [&_[data-slot=empty-header]]:gap-2 [&_[data-slot=empty]>p]:mt-1 [&_[data-slot=empty]>span>button]:mt-3 [&_[data-slot=empty]]:max-w-[300px] [&_[data-slot=empty]]:gap-3 [&_[data-slot=empty]]:p-0"
      data-mode={(historyOpen || knows) && mode === 'blank' ? 'talk' : mode}
      onKeyDownCapture={swallowEnter}
    >
      <ThreadControls
        switcher={switcher}
        onHistory={() => setHistoryOpen(true)}
        onNew={startNew}
        blank={mode === 'blank'}
      />

      {mode === 'blank' ? <ResearchRow /> : null}

      <ResearchShellContext.Provider value={research}>
        <AssistantConversation
          onModeChange={setMode}
          surface="mobile"
          switcher={switcher}
          visible={visible}
        />
      </ResearchShellContext.Provider>

      {/* Over the panel, not beside it, and not a sheet: they are other pages
          of the same place. */}
      {knows ? (
        <div className="pl-copilot-list absolute inset-0 z-20 flex flex-col">
          <MemoryList
            key={knows.open}
            onClose={hideMemory}
            open={knows.open}
            size="md"
          />
        </div>
      ) : null}
      {historyOpen ? (
        <div className="pl-copilot-list absolute inset-0 z-20 flex flex-col">
          <AssistantConversationList
            size="md"
            surface="mobile"
            onClose={() => setHistoryOpen(false)}
            onAsk={(text) => askAssistant(text, { typed: true })}
          />
        </div>
      ) : null}
    </div>
  )
})

/** A few controls and no title: the tab bar already says Assistant. */
function ThreadControls({
  switcher,
  onHistory,
  onNew,
  blank,
}: {
  switcher: AiSwitcher
  onHistory: () => void
  onNew: () => void
  /** Nothing has been asked yet. */
  blank: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="pl-copilot-head flex shrink-0 items-center gap-1.5 px-4">
      {/* Which AI answers, and the phone's way into the connect dialog. */}
      <AiProviderChip switcher={switcher} surface="mobile" />
      <HistoryChip onOpen={onHistory} />
      <span className="ml-auto" />
      <ResearchButton beside={blank} />
      <button
        type="button"
        className="pl-press-soft -mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-board"
        onClick={onNew}
        aria-label={t('assistantDock.conversations.new')}
        {...PRESS}
      >
        <Plus className="size-6" />
      </button>
    </div>
  )
}
