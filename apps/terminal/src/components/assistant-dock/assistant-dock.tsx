// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The assistant dock ───────────────────────────────────────────────
//
// Mounted outside the routed content, so it is the same assistant on
// the chart, on the bots page and in the workbench. Collapsing it hides
// the window and nothing else: the conversation stays mounted and a run
// in flight keeps running, which is the whole reason it does not live
// in a pane.
//
// Three placements, and this file owns two of them. Floating puts the
// bubble and its suggestion over the bottom-right of the workspace; bottom
// puts the same pair in a reserved strip below it (see
// AssistantBottomBar). For the nav rail the shell renders the bubble
// itself (see AssistantSidebarBubble) and only the window lives here.
// Either way the user can drag the window wherever they want it.
//
// Earlier conversations open inside the window, over the one on screen.
// None of them live anywhere but on this device unless the user turned
// syncing on.
//
// Mobile renders none of this. The phone has no room for a floating
// window and already has an Assistant tab, which mounts the same
// conversation and reaches the same rail through its own control.

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, RotateCcw } from 'lucide-react'

import { AssistantBubbleButton } from './assistant-bubble-button'
import { AssistantBottomBar } from './assistant-bottom-bar'
import { AssistantChatWindow } from './assistant-chat-window'
import { AssistantConversation } from './assistant-conversation'
import { AssistantConversationList } from './assistant-conversation-list'
import { HistoryChip } from './history-chip'
import { LookingAt } from './looking-at'
import type { CSSProperties } from 'react'
import type { AssistantConversationMode } from './assistant-conversation'
import type { AssistantRunStatus } from '@/lib/assistant-core/run-status'
import { useKeybindingLabel } from '@/hooks/use-keybindings'
import { AiProviderChip } from '@/components/ai/ai-provider-chip'
import { useAiSwitcher } from '@/components/ai/use-ai-switcher'
import { sawIdeaNews } from '@/components/assistant-memory/blank-page'
import { MemoryList } from '@/components/assistant-memory/memory-list'
import { track } from '@/lib/analytics-events'
import {
  ASSISTANT_WINDOW_ANCHOR,
  useAssistantPlacement,
} from '@/lib/assistant-core/placement'
import { useLookingAt } from '@/lib/assistant-core/use-looking-at'
import { useAssistantBubbleLabel } from '@/lib/assistant-core/use-bubble-label'
import { useQuestionFlight } from '@/lib/assistant-core/use-question-flight'
import { useWindowDrag } from '@/lib/assistant-core/use-window-drag'
import { useAssistantWindowOrigin } from '@/lib/assistant-core/use-window-origin'
import {
  askAssistant,
  toggleAssistantFrom,
  useAssistantStore,
} from '@/stores/assistant-store'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'

export function AssistantDock() {
  const { t } = useTranslation()
  const isOpen = useAssistantStore((state) => state.isOpen)
  const close = useAssistantStore((state) => state.close)
  const setRunStatus = useAssistantStore((state) => state.setRunStatus)
  const [placement] = useAssistantPlacement()

  const [listing, setListing] = useState(false)
  const knows = useAssistantStore((state) => state.knows)
  const hideMemory = useAssistantStore((state) => state.hideMemory)
  const [mode, setMode] = useState<AssistantConversationMode>('blank')
  const switcher = useAiSwitcher()
  const lookingAt = useLookingAt()
  const { label, busy, news } = useAssistantBubbleLabel()
  const shortcut = useKeybindingLabel('general.toggleAssistant')
  const drag = useWindowDrag()
  // Read off the wrapper below rather than the window itself, which
  // carries the transform this is computing.
  const { frameRef, origin } = useAssistantWindowOrigin(placement, isOpen)
  const pickRow = useQuestionFlight(drag.windowRef, listing)

  // A question from a page is not to come up behind the list.
  const asked = useAssistantStore((state) => state.seed !== null)
  useEffect(() => {
    if (asked) setListing(false)
  }, [asked])

  const startNew = () => {
    setListing(false)
    hideMemory()
    // An empty thread is a new conversation already.
    if (mode === 'blank') {
      sawIdeaNews()
      return
    }
    useAssistantConversationsStore.getState().create()
    track('assistant_conversation_action', {
      action: 'created',
      count: useAssistantConversationsStore.getState().conversations.length,
      surface: 'dock',
    })
  }

  // Straight into the store, so the nav-rail bubble sees the same phase
  // without the shell that hosts it re-rendering per token.
  const handleStatusChange = useCallback(
    (status: AssistantRunStatus) => setRunStatus(status.phase, status.toolName),
    [setRunStatus],
  )

  // The same bubble whichever of the two placements below renders it. Only
  // the surface it sits on differs, and that is the bar's business.
  const bubbleProps = {
    label,
    busy,
    news,
    open: isOpen,
    openLabel: t('assistantDock.open'),
    closeLabel: t('assistantDock.close'),
    shortcut,
    onClick: () => toggleAssistantFrom('orb'),
  }

  return (
    <>
      <div
        className={`pointer-events-none fixed z-40 ${
          drag.style ? 'top-0 left-0' : ASSISTANT_WINDOW_ANCHOR[placement]
        }`}
        style={
          drag.style
            ? ({
                left: drag.style.left,
                // Dropped low it still has room for a conversation, and it
                // never grows past the bottom of the screen.
                top: `min(${drag.style.top}, calc(100svh - 368px))`,
                '--assistant-room': `calc(100svh - min(${drag.style.top}, calc(100svh - 368px)) - 8px)`,
              } as CSSProperties)
            : undefined
        }
      >
        {/*
          No `pointer-events-auto` here. The window is hidden, never
          unmounted, so its box stays in the layout while
          collapsed: enabling hits on this wrapper parks an invisible
          target over the workspace and eats wheel events aimed at the
          pane underneath (the news column on the Discovery board). The
          window sets its own pointer-events from `open`, so the
          collapsed box stays inert and the open one does not.
        */}
        <div ref={frameRef}>
          <AssistantChatWindow
            windowRef={drag.windowRef}
            origin={origin}
            tail={placement === 'sidebar' ? 'top-left' : 'bottom-right'}
            open={isOpen}
            onClose={close}
            title={t('assistantDock.title')}
            heading={<LookingAt what={lookingAt} />}
            closeLabel={t('assistantDock.close')}
            mode={mode}
            switchRoom={switcher.room}
            dragging={drag.dragging}
            dragHandleProps={drag.dragHandleProps}
            headerActions={
              <>
                {drag.isCustom ? (
                  <button
                    type="button"
                    className="assistant-head-button"
                    aria-label={t('assistantDock.resetPosition')}
                    title={t('assistantDock.resetPosition')}
                    onClick={drag.reset}
                  >
                    <RotateCcw className="size-[15px]" />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="assistant-head-button"
                  aria-label={t('assistantDock.conversations.new')}
                  title={t('assistantDock.conversations.new')}
                  onClick={startNew}
                >
                  <Plus className="size-[17px]" />
                </button>
              </>
            }
            bar={
              <>
                <HistoryChip onOpen={() => setListing(true)} />
                {/* Which AI answers, one glance away, and the way to change
                    it. The conversation is the assistant's; the model behind
                    it is the user's own account, so it is named here. */}
                <AiProviderChip switcher={switcher} className="ml-auto" />
              </>
            }
            list={
              knows ? (
                <MemoryList
                  key={knows.open}
                  onClose={hideMemory}
                  open={knows.open}
                />
              ) : listing ? (
                <AssistantConversationList
                  onClose={(id) => {
                    pickRow(id ?? null)
                    setListing(false)
                  }}
                  onAsk={(text) => askAssistant(text, { typed: true })}
                />
              ) : null
            }
          >
            <AssistantConversation
              surface="dock"
              switcher={switcher}
              onStatusChange={handleStatusChange}
              onModeChange={setMode}
              visible={isOpen}
            />
          </AssistantChatWindow>
        </div>
      </div>

      {placement === 'floating' ? (
        <div className="pointer-events-none fixed right-4 bottom-4 z-40 flex justify-end">
          <div className="pointer-events-auto">
            <AssistantBubbleButton {...bubbleProps} />
          </div>
        </div>
      ) : null}

      {placement === 'bottom' ? <AssistantBottomBar {...bubbleProps} /> : null}
    </>
  )
}
