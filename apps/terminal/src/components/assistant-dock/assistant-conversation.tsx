// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The conversation ─────────────────────────────────────────────────
//
// Mounted once per window: inside the desktop dock, or as the mobile
// Assistant tab. Never both, because the viewport gate is exclusive and
// two mounts would mean two runs answering the same user.
//
// It stays mounted while the dock is collapsed, which is what lets a
// long run keep working while the user goes back to the chart.
//
// It shows ONE thread at a time out of however many the user has, and
// the thread it shows is the store's `activeId`. Each thread keeps its
// own Chat in AssistantChatSessions, so switching History only changes
// which one is on screen. The previous run keeps streaming, the same
// way minimizing the dock does.

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Chat, useChat } from '@ai-sdk/react'
import { lastAssistantMessageIsCompleteWithToolCalls } from 'ai'
import { ArrowDown, ArrowUpRight, Gauge, Plug, RefreshCw } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { parseBillingErrorCode } from '@pairlens/shared/billing-types'
import {
  formatMarketRef,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'

import {
  AssistantResearchCard,
  readResearchOutput,
} from './assistant-research-card'
import { AssistantApprovalCard } from './assistant-approval-card'
import { AssistantMark } from './assistant-mark'
import { LookingAt } from './looking-at'
import { UserTurn } from './user-turn'
import type { UIMessage } from 'ai'
import type {
  AiConnectSurface,
  AiProviderErrorKind,
} from '@/lib/analytics-events'
import type { AiSwitcher } from '@/components/ai/use-ai-switcher'
import type { AnsweredBy } from '@/lib/ai/answered-by'
import type { AssistantRunStatus } from '@/lib/assistant-core/run-status'
import type { AssistantPersona } from '@/lib/assistant-core/assistant-brain'
import type {
  CopilotCancelRequest,
  CopilotOrderActions,
  CopilotOrderRequest,
} from '@/components/copilot/copilot-order-card'
import i18n from '@/lib/i18n'
import { track } from '@/lib/analytics-events'
import { useCapabilityAccess } from '@/hooks/use-capability-access'
import { hostedAiEnabled } from '@/lib/hosted-ai'
import {
  classifyProviderError,
  providerErrorReason,
} from '@/lib/ai/provider-error'
import {
  answererOf,
  lastAnswerer,
  readAnswerer,
  takeovers,
  wasDeclined,
} from '@/lib/ai/answered-by'
import { resolveAiChoice } from '@/lib/ai/ai-choice'
import { useAiSetupStore } from '@/stores/ai-setup-store'
import { AiConnectCard } from '@/components/ai/ai-connect-card'
import { AiLogo, AiSwitch } from '@/components/ai/ai-switch'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { useAiName } from '@/components/ai/use-ai-name'
import { openChatGptUsage } from '@/components/ai/use-chatgpt'
import { useStickToBottom } from '@/hooks/use-stick-to-bottom'
import { useMarketData } from '@/lib/market-data-provider'
import { venueOrderSize } from '@/lib/futures/contract-size'
import { usePairlens } from '@/lib/pairlens-provider'
import { useMarketRefWithPreferred } from '@/lib/market-ref/use-market-ref'
import { useCredentialsStore } from '@/stores/credentials-store'
import {
  isVaultEnrolled,
  isVaultUnlocked,
} from '@/lib/security/vault/vault-session'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { fitTitle } from '@/lib/fit-title'
import { AuthRequiredPrompt } from '@/components/capability-gate'
import {
  BillingErrorNotice,
  IntelligenceUpgradePrompt,
} from '@/components/billing/intelligence-upsell'
import {
  CopilotChatMessage,
  endsInWork,
} from '@/components/copilot/copilot-chat-message'
import { CopilotInput } from '@/components/copilot/copilot-input'
import { asToolPart } from '@/components/copilot/tool-part'
import { CopilotOrderActionsProvider } from '@/components/copilot/copilot-order-card'
import {
  AssistantQuestionCard,
  readQuestion,
} from '@/components/assistant/assistant-question-card'

import {
  IdeaNews,
  MemoryLine,
  sawIdeaNews,
  useOpensOnNews,
} from '@/components/assistant-memory/blank-page'
import { ForgottenLine } from '@/components/assistant-memory/forgotten-line'
import { MemoryCard } from '@/components/assistant-memory/memory-card'
import { AssistantTransport } from '@/lib/assistant-core/assistant-transport'
import { storedTraderNotes } from '@/lib/ai/trader-notes'
import { useAssistantDeps } from '@/lib/assistant-core/assistant-provider'
import {
  useInstrumentInView,
  useLookingAt,
} from '@/lib/assistant-core/use-looking-at'
import { executeClientTool } from '@/lib/assistant-core/client-tools'
import { ASSISTANT_ALL_TOOL_LABELS } from '@/lib/assistant-core/tool-labels'
import { accountForOrder, tradesFromWallet } from '@/lib/copilot/order-account'
import { humanizeToolName } from '@/lib/copilot/tool-labels'
import {
  REMEMBER,
  endsOnQuestion,
  questionsIn,
  readMemoryQuestion,
} from '@/lib/assistant-core/memory-tools'
import { runSurfaceAction } from '@/lib/assistant-core/surface-tools'
import {
  isInPlay,
  isUsedIn,
  newsIn,
  readMemory,
} from '@/lib/assistant-memory/memory'
import { ideasFor } from '@/lib/assistant-memory/memory-block'
import { TYPED, textOfMessage } from '@/lib/assistant-memory/own-words'
import { deriveRunStatus } from '@/lib/assistant-core/run-status'
import { hasParkedToolCall } from '@/lib/assistant-core/run-gate'
import { AssistantChatSessions } from '@/lib/assistant-core/chat-sessions'
import { getScreenshot } from '@/lib/assistant-core/screenshot-store'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'
import { useAssistantStore } from '@/stores/assistant-store'
import { generateConversationTitle } from '@/lib/assistant-core/conversation-title'
import {
  ensureActiveConversation,
  titleFromText,
  useAssistantConversationsStore,
} from '@/stores/assistant-conversations-store'

const MAX_SCHEDULED_CHECKS = 8

/** Stable identity for an unread thread, so the chat is not rebuilt for it. */
const EMPTY_THREAD: Array<UIMessage> = []

type Outgoing = {
  text: string
  /** The user's own words, which is what may be remembered of them. */
  typed: boolean
}

const asMessage = ({ text, typed }: Outgoing) => ({
  text,
  ...(typed ? { metadata: TYPED } : {}),
})

/**
 * How long after the last change a thread is written to storage. Long
 * enough that a streaming answer is not serialized per token, short
 * enough that a window closed mid-answer keeps almost all of it.
 */
const PERSIST_DEBOUNCE_MS = 700

/**
 * How often a streaming answer is allowed to commit into React. Token
 * rate is far above a frame, and each commit re-parses the live
 * answer's markdown. 50ms is ~20fps: readable, and leaves the chart
 * under the dock its render budget.
 */
const STREAM_THROTTLE_MS = 50

/**
 * What the thread is showing: nothing asked yet, a conversation, or a question
 * that waits for an AI. The window takes its colour and width from it.
 */
export type AssistantConversationMode = 'blank' | 'talk' | 'connect'

export type AssistantConversationProps = {
  /** Called when the thread starts showing something else. */
  onModeChange?: (mode: AssistantConversationMode) => void
  /** Reports run phase up to the bubble. Only called when the phase moves. */
  onStatusChange?: (status: AssistantRunStatus) => void
  /** The switch for who answers. It is drawn over the conversation. */
  switcher?: AiSwitcher
  /** Which shell mounted this. */
  surface?: Extract<AiConnectSurface, 'dock' | 'mobile'>
  /** Whether the user can see it: open, or the phone's tab on screen. */
  visible: boolean
}

/**
 * The conversation is always live. With no AI connected the composer and the
 * starters still work: a question is kept in the thread as a waiting turn
 * with the connect card under it, and it is sent by itself once a provider
 * connects. There is no gate in front of the chat any more, because a wall
 * that says "set something up first" is where people used to leave.
 *
 * The one exception is a deployment that opted back in to hosted AI
 * (`lib/hosted-ai`). There the account and plan gates of the hosted plugin
 * still apply, exactly as they did, with the connect button as the way round.
 */
export function AssistantConversation(props: AssistantConversationProps) {
  if (hostedAiEnabled()) return <HostedAiGate {...props} />
  return <AssistantConversationHost {...props} />
}

function HostedAiGate(props: AssistantConversationProps) {
  const { t } = useTranslation()
  const access = useCapabilityAccess('ai:inference')

  if (access.status === 'auth-required') {
    return (
      <AuthRequiredPrompt
        title={t('assistantDock.authRequiredTitle')}
        description={t('assistantDock.authRequiredDescription')}
        primaryNote={t('capabilityGate.intelligenceNote')}
        alternative={<ConnectAiButton surface={props.surface ?? 'dock'} />}
      />
    )
  }

  if (access.status === 'upgrade-required') {
    return (
      <IntelligenceUpgradePrompt
        description={t('assistantDock.upgradeRequiredDescription')}
        alternative={<ConnectAiButton surface={props.surface ?? 'dock'} />}
      />
    )
  }

  return <AssistantConversationHost {...props} />
}

/**
 * Resolves which thread is on screen and hands it down as a plain prop.
 *
 * Split out so the store is only read once the assistant is actually
 * usable, and so the chat below is given a plain id rather than
 * subscribing to the whole index. The ensure runs in a layout effect
 * rather than during render:
 * creating the first conversation is a store write, and a store write
 * mid-render is a write the conversation rail is also subscribed to.
 * Before paint, so the empty frame is never shown.
 *
 * It watches `activeId` rather than running once, because there are two
 * ways to have no thread and only one of them is the first launch. The
 * other is deleting the last one, which used to leave a blank column
 * behind until a reload; now it lands you in a fresh conversation, which
 * is what deleting the only thread means.
 */
function AssistantConversationHost(props: AssistantConversationProps) {
  useOpensOnNews(props.visible)
  const activeId = useAssistantConversationsStore((state) => state.activeId)
  useLayoutEffect(() => {
    if (!activeId) ensureActiveConversation()
  }, [activeId])

  if (!activeId) return <div className="min-h-0 flex-1" />

  return <AssistantConversationInner {...props} conversationId={activeId} />
}

function AssistantConversationInner({
  onStatusChange,
  onModeChange,
  switcher,
  surface = 'dock',
  visible,
  conversationId,
}: AssistantConversationProps & { conversationId: string }) {
  const { t } = useTranslation()
  const aiName = useAiName()
  const navigate = useNavigate()

  // ── Is there an AI to ask ─────────────────────────────────────────
  //
  // Read through the same access check the resolver uses, so "connected"
  // here and "a provider resolves" in the transport cannot disagree. Kept in
  // a ref as well: the send paths below are closed over by the Chat and by
  // timers, and must see the value as it is when they run.
  const aiConnected = useCapabilityAccess('ai:inference').status === 'granted'
  const aiConnectedRef = useRef(aiConnected)
  aiConnectedRef.current = aiConnected
  const aiChoice = useAiChoice(conversationId)
  const openAiSetup = useAiSetupStore((state) => state.open)
  /** When the connect prompt was first met, for `ai_first_answer`. */
  const promptAtRef = useRef<number | null>(null)
  const resolveMarketRef = useMarketRefWithPreferred()
  const marketData = useMarketData()
  const marketDataRef = useRef(marketData)
  marketDataRef.current = marketData

  const [persona] = usePersistedState<AssistantPersona>(
    'copilot.persona',
    'balanced',
  )
  const personaRef = useRef(persona)
  personaRef.current = persona

  // schedule_check timers. The dock outlives navigation, so unlike the
  // old pane-bound copilot a scheduled follow-up actually survives the
  // user walking to another page.
  const handleSendRef = useRef<
    (
      text: string,
      origin?: 'message' | 'starter' | 'seed',
      typed?: boolean,
    ) => void
  >(() => {})
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
    }
  }, [])
  const scheduleCheck = useCallback((minutes: number, instruction: string) => {
    if (timersRef.current.size >= MAX_SCHEDULED_CHECKS) return
    const timer = setTimeout(() => {
      timersRef.current.delete(timer)
      handleSendRef.current(
        `${i18n.t('copilot.scheduledCheckPrefix', { minutes })} ${instruction}`,
        'message',
        false,
      )
    }, minutes * 60_000)
    timersRef.current.add(timer)
  }, [])

  const deps = useAssistantDeps({ scheduleCheck })
  const depsRef = useRef(deps)
  depsRef.current = deps

  const transport = useMemo(
    () =>
      new AssistantTransport({
        getDeps: () => depsRef.current,
        getPersona: () => personaRef.current,
        getNotes: storedTraderNotes,
        getMemory: storedMemory,
      }),
    [],
  )

  const hostRef = useRef({ navigate, resolveMarketRef, scheduleCheck })
  hostRef.current = { navigate, resolveMarketRef, scheduleCheck }

  // Per-thread counters: onFinish is closed over the Chat at construction,
  // so a shared pair of refs would credit a background run to whichever
  // thread happened to send last.
  const runStatsRef = useRef(
    new Map<string, { start: number; tools: number }>(),
  )
  const queuedByIdRef = useRef(new Map<string, Outgoing>())
  const [queuedEpoch, setQueuedEpoch] = useState(0)

  const onScreenRef = useRef(conversationId)
  onScreenRef.current = conversationId
  useEffect(() => {
    useAssistantStore.getState().setNews(conversationId, null)
  }, [conversationId])

  // One Chat per thread, kept across History clicks. `useChat({ chat })`
  // swaps the subscription without calling stop() on the previous one.
  const sessionsRef = useRef<AssistantChatSessions<Chat<UIMessage>> | null>(
    null,
  )
  if (!sessionsRef.current) {
    sessionsRef.current = new AssistantChatSessions({
      debounceMs: PERSIST_DEBOUNCE_MS,
      persist: (id, messages) => {
        useAssistantConversationsStore.getState().setMessages(id, messages)
      },
      onReady: (id, chat) => {
        const waiting = queuedByIdRef.current.get(id)
        if (!waiting) {
          // Somebody else's thread is on screen, so History carries the news.
          if (id !== onScreenRef.current && chat.status !== 'error')
            useAssistantStore
              .getState()
              .setNews(
                id,
                hasParkedToolCall(chat.messages) ||
                  findPendingQuestion(chat.messages)
                  ? 'waiting'
                  : 'answered',
              )
          return
        }
        // Held for want of an AI, not for a run to finish: it leaves when
        // one connects, through the flush effect below.
        if (!aiConnectedRef.current) return
        const thread = chat.messages
        if (hasParkedToolCall(thread) || findPendingQuestion(thread)) return
        queuedByIdRef.current.delete(id)
        setQueuedEpoch((n) => n + 1)
        runStatsRef.current.set(id, { start: Date.now(), tools: 0 })
        void chat.sendMessage(asMessage(waiting))
      },
      create: (id) =>
        new Chat({
          id,
          messages:
            useAssistantConversationsStore.getState().threads[id] ??
            EMPTY_THREAD,
          transport,
          // ask_user and approval-gated surface actions have no execute:
          // the run parks on them and resumes by itself once every call
          // in the last message carries a result. Must live on the Chat:
          // useChat does not refresh these callbacks when `chat` is passed.
          // An answer that ends on a memory card is done, though: the card is
          // for the user and says nothing the model still needs.
          sendAutomaticallyWhen: (options) =>
            lastAssistantMessageIsCompleteWithToolCalls(options) &&
            !endsOnQuestion(options.messages.at(-1)),
          onToolCall: ({ toolCall }) => {
            const stats = runStatsRef.current.get(id) ?? {
              start: 0,
              tools: 0,
            }
            stats.tools += 1
            runStatsRef.current.set(id, stats)
            const host = hostRef.current
            executeClientTool(
              toolCall.toolName,
              toolCall.input as Record<string, unknown> | undefined,
              {
                chart: depsRef.current.getChart(),
                navigate: host.navigate,
                resolveMarketRef: host.resolveMarketRef,
                scheduleCheck: host.scheduleCheck,
                toolCallId: toolCall.toolCallId,
              },
            )
          },
          onFinish: ({ isError, isAbort }) => {
            const stats = runStatsRef.current.get(id)
            track('assistant_run_completed', {
              outcome: 'success',
              tool_calls: stats?.tools ?? 0,
              duration_ms: stats?.start ? Date.now() - stats.start : 0,
            })
            // The first answer after meeting the connect prompt: the moment
            // the whole "ask first, connect second" flow exists for.
            const promptAt = promptAtRef.current
            if (promptAt === null || isError || isAbort) return
            promptAtRef.current = null
            const ai = resolveAiChoice(depsRef.current.pluginManager, id)
            if (!ai) return
            track('ai_first_answer', {
              plugin_id: ai.provider.manifest.id,
              seconds_since_prompt: Math.round((Date.now() - promptAt) / 1000),
            })
          },
        }),
    })
  }
  const sessions = sessionsRef.current
  const chat = sessions.get(conversationId)

  const {
    messages,
    status,
    sendMessage,
    stop,
    error,
    regenerate,
    addToolOutput,
  } = useChat({
    chat,
    throttle: STREAM_THROTTLE_MS,
  })

  // Ids only, sorted: the index is ordered by updatedAt, and a background
  // thread that keeps growing would otherwise reorder it on every persist
  // and re-render the conversation on screen for nothing.
  const liveIds = useAssistantConversationsStore((state) =>
    state.conversations
      .map((row) => row.id)
      .sort()
      .join('\0'),
  )
  useEffect(() => {
    if (!liveIds) return
    const ids = liveIds.split('\0')
    sessions.prune(ids)
    const live = new Set(ids)
    for (const id of queuedByIdRef.current.keys()) {
      if (!live.has(id)) queuedByIdRef.current.delete(id)
    }
  }, [liveIds, sessions])
  useEffect(
    () => () => {
      sessionsRef.current?.dispose()
    },
    [],
  )

  // ── Run status, reported up to the bubble ────────────────────────────
  //
  // Prefer the thread on screen, then any Chat still working in the
  // background, so switching away from a live answer does not make the
  // bubble look idle.
  const bgRevision = useSyncExternalStore(
    sessions.subscribe,
    sessions.getSnapshot,
    sessions.getSnapshot,
  )
  const visibleStatus = deriveRunStatus(messages, status)
  const runStatus =
    visibleStatus.phase !== 'idle' || bgRevision < 0
      ? visibleStatus
      : sessions.busiestStatus()
  const lastReportedRef = useRef<string>('')
  useEffect(() => {
    const key = `${runStatus.phase}:${runStatus.toolName ?? ''}`
    if (lastReportedRef.current === key) return
    lastReportedRef.current = key
    onStatusChange?.(runStatus)
  }, [runStatus, onStatusChange])

  // The same thing per thread, for the rows of the list. The revision moves
  // when any of them starts, stops or does something else.
  useEffect(() => {
    useAssistantStore.getState().setRuns(sessions.running())
  }, [bgRevision, sessions])

  // ── Naming the thread ─────────────────────────────────────────────
  //
  // The first user message titles it immediately, so the rail never
  // shows a nameless row, and the model is asked in the background for
  // something better. One attempt per thread: a title that failed to
  // generate is not worth retrying on every render, and the fallback is
  // already readable.
  const titledRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (messages.length === 0 || titledRef.current.has(conversationId)) return
    const first = messages.find((message) => message.role === 'user')
    const seed = first ? textOf(first) : ''
    if (!seed.trim()) return
    titledRef.current.add(conversationId)

    const store = useAssistantConversationsStore.getState()
    const existing = store.conversations.find(
      (meta) => meta.id === conversationId,
    )
    if (existing?.title) return
    store.rename(conversationId, titleFromText(seed))

    let cancelled = false
    void generateConversationTitle(
      depsRef.current.pluginManager,
      seed,
      conversationId,
    ).then((title) => {
      if (cancelled || !title) return
      useAssistantConversationsStore.getState().rename(conversationId, title)
    })
    return () => {
      cancelled = true
    }
  }, [messages, conversationId])

  // ── Sending ───────────────────────────────────────────────────────
  const pendingQuestion = findPendingQuestion(messages)

  const answerQuestion = useCallback(
    (toolCallId: string, answer: string) => {
      addToolOutput({
        tool: 'ask_user',
        toolCallId,
        output: { answer },
      })
    },
    [addToolOutput],
  )

  /**
   * Bumped whenever the user puts something into the thread. Scrolling up
   * parks the view, and that is right for reading, but it must not outlive
   * the user's own send: writing a message is as explicit as it gets that
   * they want to see what happens next. Re-pinning here is also what makes
   * the answer follow, because the pin is what the growth observer checks.
   */
  const [jumpSignal, setJumpSignal] = useState(0)
  const jumpToLatest = useCallback(() => setJumpSignal((n) => n + 1), [])

  const send = useCallback(
    (outgoing: Outgoing) => {
      runStatsRef.current.set(conversationId, {
        start: Date.now(),
        tools: 0,
      })
      jumpToLatest()
      sendMessage(asMessage(outgoing))
    },
    [sendMessage, jumpToLatest, conversationId],
  )

  // One message may wait for the run in flight. A turn can span 28 steps
  // and minutes of wall-clock, and the composer used to be dead for all of
  // it, so a correction that occurred to the user halfway through was
  // simply lost. A backlog is deliberately not supported: the second
  // queued message would be answered with context from before an answer
  // the user has not read yet. Keyed per thread so a follow-up typed
  // here is not flushed into the conversation they switched to.
  const queued =
    queuedEpoch < 0 ? null : (queuedByIdRef.current.get(conversationId) ?? null)

  const setQueued = useCallback(
    (outgoing: Outgoing | null) => {
      if (outgoing === null) queuedByIdRef.current.delete(conversationId)
      else queuedByIdRef.current.set(conversationId, outgoing)
      setQueuedEpoch((n) => n + 1)
    },
    [conversationId],
  )

  const mode: AssistantConversationMode =
    queued !== null && !aiConnected
      ? 'connect'
      : messages.length === 0 && queued === null
        ? 'blank'
        : 'talk'
  // Before paint: the window behind this changes colour with it.
  useLayoutEffect(() => {
    onModeChange?.(mode)
  }, [mode, onModeChange])

  const isBlank = mode === 'blank'
  const closeSwitch = switcher?.close
  const handleSend = useCallback(
    (
      text: string,
      origin: 'message' | 'starter' | 'seed' = 'message',
      typed = origin === 'message',
    ) => {
      closeSwitch?.()
      // Asking is having read what was on the empty page.
      if (isBlank) sawIdeaNews()
      // No AI connected: keep the question in the thread and show the
      // connect card under it. It is sent by itself once a provider
      // connects. A second message replaces the first rather than queueing
      // behind it, because here it is a rephrasing, not a follow-up.
      if (!aiConnectedRef.current) {
        if (promptAtRef.current === null) promptAtRef.current = Date.now()
        track('ai_connect_prompt_shown', { surface, trigger: origin })
        jumpToLatest()
        setQueued({ text, typed })
        return
      }
      // A typed message while a question is open answers it. Sending a
      // fresh turn instead would leave the tool call dangling, and a
      // conversation with a dangling call cannot be continued at all.
      if (pendingQuestion) {
        jumpToLatest()
        answerQuestion(pendingQuestion.toolCallId, text)
        return
      }
      // A failed run is over, not in flight. Queueing behind it parked the
      // message for good (nothing flushes from `error`), and with a
      // provider of the user's own a failed run is an ordinary event: a
      // revoked key, an empty balance. The next message just goes.
      if (status !== 'ready' && status !== 'error') {
        track('assistant_message_queued')
        // The queued turn renders at the end of the thread. Parking the
        // view above it would show nothing for the message they just
        // typed, which reads as the composer having swallowed it.
        jumpToLatest()
        setQueued({ text, typed })
        return
      }
      send({ text, typed })
    },
    [
      send,
      status,
      pendingQuestion,
      answerQuestion,
      jumpToLatest,
      setQueued,
      surface,
      closeSwitch,
      isBlank,
    ],
  )
  handleSendRef.current = handleSend

  // Flush when the run is genuinely over, not merely idle. A parked
  // approval or question also reads as `ready`, and sending there would
  // strand the tool call the run is waiting on.
  // A run that failed is over too: a message queued behind it goes once,
  // rather than sitting under an error that only Retry could clear.
  const parked = pendingQuestion !== null || hasParkedToolCall(messages)
  const runOver = status === 'ready' || status === 'error'
  useEffect(() => {
    if (queued === null || !runOver || parked || !aiConnected) return
    setQueued(null)
    send(queued)
  }, [queued, runOver, parked, send, aiConnected, setQueued])

  // A surface asked the assistant something. Consumed once. A seed that
  // does not send lands in the composer instead, so a "Build with AI"
  // button can open the chat with the request already typed.
  const seed = useAssistantStore((state) => state.seed)
  const consumeSeed = useAssistantStore((state) => state.consumeSeed)
  const [composerSeed, setComposerSeed] = useState<{
    text: string
    signal: number
  }>({ text: '', signal: 0 })
  useEffect(() => {
    if (!seed) return
    const taken = consumeSeed()
    if (!taken || !taken.prompt.trim()) return
    if (taken.send) {
      handleSend(taken.prompt, 'seed', taken.typed)
      return
    }
    setComposerSeed((previous) => ({
      text: taken.prompt,
      signal: previous.signal + 1,
    }))
  }, [seed, consumeSeed, handleSend])

  const handleRegenerate = useCallback(() => {
    track('assistant_regenerated', { after_error: Boolean(error) })
    runStatsRef.current.set(conversationId, { start: Date.now(), tools: 0 })
    regenerate()
  }, [regenerate, error, conversationId])

  // ── Order execution for the confirm cards ─────────────────────────
  const orderActions = useMemo<CopilotOrderActions>(
    () => ({
      tradingMode: 'paper',
      placeOrder: async (req: CopilotOrderRequest, mode) => {
        const md = marketDataRef.current
        if (!md)
          return { success: false, error: i18n.t('copilot.tradingUnavailable') }
        // Sealed vault is checked BEFORE the credential lookup: the store
        // is empty because it could not read, not because nothing is
        // stored, and "add API keys" would be exactly the wrong advice.
        if (isVaultEnrolled() && !isVaultUnlocked()) {
          return {
            success: false,
            error: i18n.t('security.vault.orderBlocked'),
          }
        }
        const venue =
          md.availableMarkets.find((info) => info.marketId === req.market)
            ?.displayName ?? req.market
        // `place_order` already refuses these. Cards from an older chat still
        // reach here.
        if (tradesFromWallet(md.availableMarkets, req.market)) {
          return {
            success: false,
            error: i18n.t('copilot.walletUseTicket', { market: venue }),
          }
        }
        const cred = accountForOrder(
          useCredentialsStore.getState().credentials,
          req.market,
          mode,
        )
        if (!cred) {
          return {
            success: false,
            error: i18n.t(
              mode === 'live'
                ? 'copilot.noCredentialsForMarket'
                : 'copilot.noPaperAccount',
              { market: venue },
            ),
          }
        }
        // The proposal is in the base asset; a perp venue counts contracts.
        const sized = await venueOrderSize(req.market, req.pair, req.size)
        if (!sized) {
          return {
            success: false,
            error: i18n.t('copilot.contractSizeUnknown', { pair: req.pair }),
          }
        }
        const params: Record<string, unknown> = {
          market: req.market,
          pair: req.pair,
          side: req.side,
          type: req.type,
          ...sized,
          mode,
          credentialId: cred.id,
          analyticsSource: 'copilot',
        }
        if (req.type === 'limit' && req.price != null) {
          params.price = String(req.price)
        }
        try {
          const result = await md.placeOrder(params)
          return {
            success: result.success,
            orderId: result.orderId,
            error: result.error,
          }
        } catch (err) {
          return {
            success: false,
            error: err instanceof Error ? err.message : String(err),
          }
        }
      },
      cancelOrder: async (req: CopilotCancelRequest) => {
        const md = marketDataRef.current
        if (!md)
          return { success: false, error: i18n.t('copilot.tradingUnavailable') }
        try {
          const result = await md.cancelOrder(req.market, req.orderId, req.pair)
          return { success: result.success, error: result.error }
        } catch (err) {
          return {
            success: false,
            error: err instanceof Error ? err.message : String(err),
          }
        }
      },
    }),
    [],
  )

  // The assistant's own UI vocabulary. A tool that has something better
  // to show than a status chip claims its own renderer here; everything
  // else falls through to the chip, and a tool nobody has taught the UI
  // about still renders.
  const renderToolPartImpl = useCallback(
    (tool: ReturnType<typeof asToolPart>) => {
      if (!tool) return null

      if (tool.toolName === 'ask_user' && tool.toolCallId) {
        const { question, options } = readQuestion(tool.input)
        if (!question) return null
        const answered = tool.output?.answer
        const toolCallId = tool.toolCallId
        return (
          <AssistantQuestionCard
            question={question}
            options={options}
            answer={typeof answered === 'string' ? answered : null}
            onAnswer={(answer) => answerQuestion(toolCallId, answer)}
          />
        )
      }

      // The chart PNG the engine handed back during the call. Kept out of
      // the tool result on purpose (see screenshot-store.ts), so this is
      // the only place it can appear.
      if (tool.toolName === 'take_screenshot') {
        const dataUrl = getScreenshot(tool.toolCallId)
        if (dataUrl) {
          return (
            <img
              src={dataUrl}
              alt={t('copilot.chartScreenshot')}
              className="max-h-72 w-auto max-w-full rounded-chip"
            />
          )
        }
      }

      if (tool.toolName === REMEMBER && tool.toolCallId && tool.output) {
        const question = readMemoryQuestion(tool.output)
        // Turned down before anybody saw it: there is nothing to tell.
        if (!question) return <></>
        return (
          <MemoryCard
            ask={tool.toolCallId}
            conversationId={conversationId}
            question={question}
            surface={surface}
          />
        )
      }

      if (tool.toolName === 'forget' && tool.output) {
        const { items } = readMemory({ items: tool.output.forgotten })
        return items.length > 0 ? <ForgottenLine items={items} /> : <></>
      }

      if (tool.toolName === 'deep_research') {
        const research = readResearchOutput(tool.output)
        if (research) return <AssistantResearchCard {...research} />
      }

      // A surface action marked needsApproval is declared without an
      // execute, so the run is parked right here waiting for an answer.
      const gated = depsRef.current.registry.getAction(tool.toolName)
      if (gated?.needsApproval && tool.toolCallId) {
        const toolCallId = tool.toolCallId
        const output = tool.output as
          { approved?: boolean; declined?: boolean } | undefined
        return (
          <AssistantApprovalCard
            title={humanizeToolName(tool.toolName)}
            description={gated.description}
            args={tool.input}
            outcome={output?.declined ? 'declined' : output ? 'approved' : null}
            onApprove={async () => {
              const result = await runSurfaceAction(
                depsRef.current.registry,
                tool.toolName,
                tool.input,
              )
              addToolOutput({
                tool: tool.toolName,
                toolCallId,
                output: { approved: true, result },
              })
            }}
            onDecline={() =>
              addToolOutput({
                tool: tool.toolName,
                toolCallId,
                output: {
                  declined: true,
                  reason: 'The user declined this action.',
                },
              })
            }
          />
        )
      }

      return null
    },
    [answerQuestion, addToolOutput, conversationId, surface, t],
  )
  // Stable identity for the list: a new callback every token would defeat
  // CopilotChatMessage's memo and re-parse every historical answer.
  const renderToolPartRef = useRef(renderToolPartImpl)
  renderToolPartRef.current = renderToolPartImpl
  const renderToolPart = useCallback(
    (tool: ReturnType<typeof asToolPart>) => renderToolPartRef.current(tool),
    [],
  )

  // The starters follow the screen: over a chart they name what it shows, and
  // a prediction event gets asked about, not drawn on.
  const instrument = useInstrumentInView()
  const symbol = instrument?.symbol
  const hasIdea = useIdeaInView(conversationId)
  const quickActions = useMemo(() => {
    if (symbol)
      return [
        hasIdea
          ? t('assistantMemory.blank.askAboutIdea', { symbol })
          : t('assistantDock.quickPlan', { symbol }),
        t('assistantDock.quickLevels', { symbol }),
        t('assistantDock.quickAlert', { symbol }),
        t('assistantDock.quickWhatsMoving'),
      ]
    return [
      ...(instrument ? [t('assistantDock.suggest.predictionEvent')] : []),
      t('assistantDock.quickWhatsMoving'),
      t('assistantDock.quickPortfolio'),
      t('assistantDock.quickBuildAlert'),
    ]
  }, [symbol, hasIdea, instrument !== null, t])

  const billingErrorCode = parseBillingErrorCode(error?.message)
  // Whose refusal is it. With the user's own provider the useful errors are
  // the provider's, and "try again" is the wrong advice for most of them.
  const providerErrorKind: AiProviderErrorKind | null =
    error && !billingErrorCode ? classifyProviderError(error) : null
  // The provider's own words, under ours. A rejected key and a plan have a
  // full sentence already, and their raw text is a key fragment or a code.
  const providerReason =
    providerErrorKind &&
    ['quota', 'rate-limit', 'model', 'unknown'].includes(providerErrorKind)
      ? providerErrorReason(error)
      : null
  const providerName = aiChoice ? aiName(aiChoice.provider.manifest) : null
  const trackedErrorRef = useRef<unknown>(null)
  useEffect(() => {
    if (!error || trackedErrorRef.current === error) return
    trackedErrorRef.current = error
    const stats = runStatsRef.current.get(conversationId)
    track('assistant_run_completed', {
      outcome: 'error',
      tool_calls: stats?.tools ?? 0,
      duration_ms: stats?.start ? Date.now() - stats.start : 0,
    })
    const ai = resolveAiChoice(depsRef.current.pluginManager, conversationId)
    const kind = classifyProviderError(error)
    if (ai && kind !== 'unknown') {
      track('ai_provider_error_shown', {
        plugin_id: ai.provider.manifest.id,
        kind,
      })
    }
  }, [error, conversationId])

  const newVoices = useMemo(
    () => takeovers(messages, aiChoice ? answererOf(aiChoice) : null),
    [messages, aiChoice],
  )

  const switching = switcher !== undefined && switcher.phase !== 'shut'
  const aiSwitch =
    switching && aiChoice ? (
      <AiSwitch
        switcher={switcher}
        conversationId={conversationId}
        choice={aiChoice}
        answeredBy={lastAnswerer(messages)?.provider ?? null}
        busy={!runOver}
        size={surface === 'mobile' ? 'md' : 'sm'}
        surface={surface}
      />
    ) : null
  const covered = switcher?.phase === 'open' && surface === 'dock'

  return (
    <CopilotOrderActionsProvider value={orderActions}>
      <div className="relative flex min-h-0 flex-auto flex-col">
        <div className="flex min-h-0 flex-auto flex-col" inert={covered}>
          <AssistantMessageList
            newVoices={newVoices}
            messages={messages}
            status={status}
            renderToolPart={renderToolPart}
            // The starters live on the empty screen, not above the composer:
            // they were only ever shown on an empty thread anyway, and there
            // they are an invitation rather than another strip of chrome.
            quickActions={quickActions}
            onQuickAction={(text) => handleSend(text, 'starter')}
            starterContext={instrument ? 'chart' : 'global'}
            queued={queued?.text ?? null}
            jumpSignal={jumpSignal}
            onRegenerate={status === 'ready' ? handleRegenerate : undefined}
            aiConnected={aiConnected}
            surface={surface}
            visible={visible}
            conversationId={conversationId}
          />
          {error ? (
            <div className="assistant-gutter shrink-0 pb-2">
              {billingErrorCode ? (
                <BillingErrorNotice code={billingErrorCode} />
              ) : (
                // A failed run used to be a dead end: the prompt was gone and
                // the only way forward was to type it again. Now it names the
                // cause when the provider gave one, and puts the fix beside it.
                <div
                  className="assistant-tile flex flex-wrap items-center gap-2 py-2 pr-2 pl-3.5 text-[13px] leading-snug"
                  role="alert"
                  data-testid="assistant-error"
                  data-error-kind={providerErrorKind ?? undefined}
                >
                  <span
                    className={cn(
                      'min-w-0 flex-1',
                      // Two voices need the whole line; the buttons go under.
                      providerReason ? 'basis-full' : 'basis-40',
                    )}
                  >
                    {providerErrorKind && providerErrorKind !== 'unknown'
                      ? providerErrorText(
                          providerErrorKind,
                          providerName ??
                            t('aiConnect.providerError.yourProvider'),
                          t,
                        )
                      : providerReason
                        ? t('aiConnect.providerError.refused', {
                            provider:
                              providerName ??
                              t('aiConnect.providerError.yourProvider'),
                          })
                        : t('assistantDock.genericError')}
                    {providerReason ? (
                      <span
                        className="text-muted-foreground mt-0.5 block break-words"
                        data-testid="assistant-error-reason"
                      >
                        {providerReason}
                      </span>
                    ) : null}
                  </span>
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    {providerErrorKind === 'plan-limit' ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={openChatGptUsage}
                      >
                        <Gauge />
                        {t('aiConnect.chatgpt.manageUsage')}
                      </Button>
                    ) : null}
                    {providerErrorKind && providerErrorKind !== 'unknown' ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          openAiSetup({
                            target:
                              providerErrorKind === 'signed-out'
                                ? 'chatgpt'
                                : 'home',
                            surface,
                          })
                        }
                      >
                        <Plug />
                        {providerErrorKind === 'signed-out'
                          ? t('aiConnect.providerError.signIn')
                          : providerErrorKind === 'auth' ||
                              providerErrorKind === 'model'
                            ? t('aiConnect.providerError.fix')
                            : t('aiConnect.chip.switch')}
                      </Button>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleRegenerate}
                    >
                      <RefreshCw />
                      {t('copilot.retry')}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
        {surface === 'dock' ? aiSwitch : null}
      </div>
      <CopilotInput
        onSend={(text) => handleSend(text)}
        status={status}
        onStop={stop}
        // A question held for want of an AI can be replaced by a rephrasing,
        // so the composer only refuses a second message during a real run.
        queued={queued !== null && aiConnected}
        seedText={composerSeed.text}
        seedSignal={composerSeed.signal}
        placeholder={
          pendingQuestion
            ? t('assistantDock.answerPlaceholder')
            : t('assistantDock.placeholder')
        }
      />
      {/* On the phone it is a sheet over all of this, composer included. */}
      {surface === 'mobile' ? aiSwitch : null}
    </CopilotOrderActionsProvider>
  )
}

// ── Message list ─────────────────────────────────────────────────────

function AssistantMessageList({
  messages,
  newVoices,
  status,
  renderToolPart,
  quickActions,
  onQuickAction,
  starterContext,
  queued,
  jumpSignal,
  onRegenerate,
  aiConnected,
  surface,
  visible,
  conversationId,
}: {
  messages: Array<UIMessage>
  /** Questions that somebody else than before answers, by message id. */
  newVoices: Map<string, AnsweredBy>
  status: string
  renderToolPart: (tool: ReturnType<typeof asToolPart>) => React.ReactNode
  quickActions: Array<string>
  onQuickAction: (text: string) => void
  starterContext: 'chart' | 'global'
  /** Text waiting for the current run to finish, shown as a pending turn. */
  queued: string | null
  /** Bumped when the user sends: go to the bottom and re-pin, whatever
   * they had scrolled to. */
  jumpSignal: number
  onRegenerate?: () => void
  /** False while no provider resolves: the list then carries the connect card. */
  aiConnected: boolean
  surface: Extract<AiConnectSurface, 'dock' | 'mobile'>
  visible: boolean
  conversationId: string
}) {
  const { t } = useTranslation()
  const isStreaming = status === 'streaming' || status === 'submitted'
  const { contentRef, scrollToBottom, isPinned, hasUnseen } = useStickToBottom({
    enabled: isStreaming,
  })
  const last = messages.at(-1)
  const lastId = last?.id
  // The line above the answer already carries the assistant's own mark.
  const saysWhatItDoes =
    isStreaming &&
    last?.role === 'assistant' &&
    endsInWork(last, renderToolPart)

  // Runs after the render that added the message, so the height it scrolls
  // to already includes it. Skips the initial value so opening a thread
  // does not yank a restored scroll position.
  const seenJump = useRef(jumpSignal)
  useEffect(() => {
    if (seenJump.current === jumpSignal) return
    seenJump.current = jumpSignal
    // Instant, not smooth. A smooth scroll fires scroll events all the way
    // down, and every one of them is read as "not at the bottom" while the
    // answer is already streaming in, which unpins the view and flashes the
    // chip at the user for the whole animation.
    scrollToBottom()
  }, [jumpSignal, scrollToBottom])

  const news = useAssistantMemoryStore(({ memory }) => newsIn(memory))
  const quotes = useMemo(() => quotedWords(messages), [messages])
  const heading = (title: string) =>
    surface === 'mobile' ? <OpenPage title={title} /> : <h2>{title}</h2>

  // A question held for want of an AI is a thread of one: it must be on
  // screen, with the card under it, not hidden behind the empty state.
  if (messages.length === 0 && queued === null) {
    if (news)
      return (
        <div className="assistant-blank flex min-h-0 flex-auto flex-col justify-end overflow-y-auto">
          <IdeaNews
            heading={heading}
            item={news}
            onAsk={(text) => onQuickAction(text)}
            visible={visible}
          />
        </div>
      )
    return (
      <div className="assistant-blank flex min-h-0 flex-auto flex-col justify-end overflow-y-auto">
        {heading(t('assistantDock.emptyTitle'))}
        {/* The starters name what THIS screen can do: an instrument on a
            chart, a workflow on the workflows page. With no AI connected they
            work just the same, the question is kept while one is connected. */}
        <div className="assistant-asks flex flex-col">
          {quickActions.map((action, position) => (
            <button
              key={action}
              type="button"
              onClick={() => {
                // Position and context only. The text names the pair on a
                // chart, and a per-user record of which instruments someone
                // asks about is not what this measures.
                track('assistant_starter_used', {
                  position,
                  context: starterContext,
                })
                onQuickAction(action)
              }}
              className="assistant-ask"
              data-rise
            >
              <span className="min-w-0">{action}</span>
              <ArrowUpRight className="size-4 shrink-0" />
            </button>
          ))}
          <MemoryLine conversationId={conversationId} />
        </div>
      </div>
    )
  }

  return (
    // `relative` so the jump-to-latest button can hang over the scroller
    // without a second wrapper in the flex chain.
    <div className="relative flex min-h-0 flex-auto flex-col">
      <div className="assistant-thread no-scrollbar min-h-0 flex-auto overflow-y-auto overscroll-contain">
        {/* The ref belongs on THIS element, the one that grows, not on the
            scroller above it. The hook walks up from here to find the
            scroller and watches this box for height changes, so putting it
            one level up breaks the follow silently: the observer ends up on
            a flex-sized box that never changes height. */}
        <div
          className="assistant-gutter flex flex-col gap-2 pb-2.5"
          ref={contentRef}
        >
          {messages.map((message) => {
            const voice = newVoices.get(message.id)
            const answerer = readAnswerer(message)
            return (
              <Fragment key={message.id}>
                {voice ? (
                  <AboutTheAi
                    by={voice}
                    text={t('aiSwitch.takesOver', { model: voice.name })}
                  />
                ) : null}
                <CopilotChatMessage
                  message={message}
                  quote={quotes.get(message.id)}
                  toolLabels={ASSISTANT_ALL_TOOL_LABELS}
                  renderToolPart={renderToolPart}
                  // Only the newest answer can be regenerated. Rewriting an
                  // older one would throw away every turn after it.
                  onRegenerate={
                    message.id === lastId && message.role === 'assistant'
                      ? onRegenerate
                      : undefined
                  }
                  live={isStreaming && message.id === lastId}
                />
                {wasDeclined(message) && answerer ? (
                  <AboutTheAi
                    by={answerer}
                    text={t('aiSwitch.declined', { model: answerer.name })}
                  />
                ) : null}
              </Fragment>
            )
          })}
          {queued !== null ? (
            <QueuedTurn text={queued} waitingForAi={!aiConnected} />
          ) : null}
          {!aiConnected ? (
            <AiConnectCard surface={surface} hasQuestion={queued !== null} />
          ) : null}
          {isStreaming && !saysWhatItDoes ? <TypingIndicator /> : null}
        </div>
      </div>

      {/* Scrolling up during a long run parks the view, which is the point.
          The pill is what stops that from costing you the answer, and it
          says which of the two situations you are in: the thread simply
          moved on without you, or something new is waiting down there. The
          second reads louder because it is the one worth interrupting for. */}
      {!isPinned && (messages.length > 0 || queued !== null) ? (
        <button
          type="button"
          onClick={() => scrollToBottom()}
          data-unseen={hasUnseen ? '' : undefined}
          className="absolute inset-x-0 bottom-2 mx-auto flex h-8 w-fit cursor-pointer items-center gap-1.5 rounded-chip bg-raised px-3 text-[13px] font-semibold data-unseen:bg-field-iris data-unseen:text-ink"
        >
          <ArrowDown className="size-3.5" />
          {hasUnseen ? t('copilot.newMessages') : t('copilot.jumpToLatest')}
        </button>
      ) : null}
    </div>
  )
}

/**
 * The phone's blank page: what the assistant can see, and the question as big
 * as the screen takes it. The window has a title line for the first and no
 * room for the second. Each word is its own box, because they land one by one
 * when the tab opens (`mobile/stage`).
 */
function OpenPage({ title }: { title: string }) {
  const what = useLookingAt()
  return (
    <>
      <div className="flex shrink-0 px-4 pb-3.5" data-rise>
        <LookingAt what={what} />
      </div>
      <h2
        data-move="ask-title"
        style={{
          fontSize: fitTitle(title, {
            size: 71,
            width: Math.min(window.innerWidth, 480) - 32,
            height: window.innerHeight * 0.24,
            leading: 0.87,
          }),
        }}
      >
        {title.split(' ').map((word, i) => (
          <Fragment key={i}>
            {i > 0 ? ' ' : null}
            <span className="inline-block" data-word>
              {word}
            </span>
          </Fragment>
        ))}
      </h2>
    </>
  )
}

/**
 * A message the user wrote while the assistant was still working. It is a
 * real turn that has not left yet, so it looks like one and says plainly
 * that it is waiting.
 */
function QueuedTurn({
  text,
  waitingForAi,
}: {
  text: string
  /** Held because no AI is connected, not because a run is in flight. */
  waitingForAi: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <UserTurn text={text} waiting />
      <p className="assistant-did px-2">
        <span className="size-1.5 shrink-0 rounded-full bg-field-iris" />
        {waitingForAi ? t('aiConnect.waiting') : t('copilot.queued')}
      </p>
    </div>
  )
}

/** One quiet line in the conversation about who is answering it. */
function AboutTheAi({ by, text }: { by: AnsweredBy; text: string }) {
  const { pluginManager } = usePairlens()
  const manifest = pluginManager
    .getInstalledPlugins()
    .find((plugin) => plugin.manifest.id === by.provider)?.manifest
  return (
    <p className="ai-takes-over animate-in fade-in">
      {manifest ? (
        <AiLogo
          id={manifest.id}
          name={manifest.name}
          icon={manifest.icon}
          size={18}
        />
      ) : null}
      {text}
    </p>
  )
}

/** The assistant's own bubble with its dots going: still working. */
function TypingIndicator() {
  return (
    // Where the live line's own mark will be, so it stands still.
    <div className="px-1.5" aria-hidden>
      <AssistantMark size={30} busy />
    </div>
  )
}

/** The hosted-AI gates' way round: connect your own instead. */
function ConnectAiButton({
  surface,
}: {
  surface: Extract<AiConnectSurface, 'dock' | 'mobile'>
}) {
  const { t } = useTranslation()
  const open = useAiSetupStore((state) => state.open)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => open({ target: 'home', surface })}
    >
      <Plug className="size-3.5" />
      {t('aiConnect.title')}
    </Button>
  )
}

/**
 * One sentence per kind, as whole literals so the i18n audit can see them.
 * `unknown` never reaches here: it has the provider's own reason, or the
 * generic line.
 */
function providerErrorText(
  kind: Exclude<AiProviderErrorKind, 'unknown'>,
  provider: string,
  t: (key: string, values?: Record<string, unknown>) => string,
): string {
  switch (kind) {
    case 'auth':
      return t('aiConnect.providerError.auth', { provider })
    case 'quota':
      return t('aiConnect.providerError.quota', { provider })
    case 'rate-limit':
      return t('aiConnect.providerError.rateLimit', { provider })
    case 'model':
      return t('aiConnect.providerError.model', { provider })
    case 'network':
      return t('aiConnect.providerError.network', { provider })
    case 'plan-limit':
      return t('aiConnect.providerError.planLimit', { provider })
    case 'plan-ineligible':
      return t('aiConnect.providerError.planIneligible', { provider })
    case 'signed-out':
      return t('aiConnect.providerError.signedOut', { provider })
  }
}

/** Every text part of a message, joined. What a title is written from. */
function textOf(message: UIMessage): string {
  const chunks: Array<string> = []
  for (const part of message.parts) {
    if (part.type === 'text' && typeof part.text === 'string') {
      chunks.push(part.text)
    }
  }
  return chunks.join('\n')
}

// ── What was kept ────────────────────────────────────────────────────

/** The words that a card in this conversation asks about, by message id. */
function quotedWords(messages: Array<UIMessage>): Map<string, string> {
  const quotes = new Map<string, string>()
  for (const { source } of messages.flatMap(questionsIn)) {
    const said = messages.find(({ id }) => id === source.messageId)
    if (said)
      quotes.set(said.id, textOfMessage(said).slice(source.start, source.end))
  }
  return quotes
}

/** Whether the instrument on screen has an idea that this thread may know. */
function useIdeaInView(conversationId: string): boolean {
  const { pathname } = useLocation()
  return useAssistantMemoryStore(({ memory }) => {
    if (!isUsedIn(memory, conversationId)) return false
    const ref = parseMarketRefPath(pathname)
    const now = Date.now()
    return ideasFor(memory, ref && formatMarketRef(ref), now).some((item) =>
      isInPlay(item, now),
    )
  })
}

// ── Pending question ─────────────────────────────────────────────────

type PendingQuestion = { toolCallId: string; question: string }

function findPendingQuestion(
  messages: Array<UIMessage>,
): PendingQuestion | null {
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant') return null
  for (const part of last.parts) {
    const tool = asToolPart(part)
    if (!tool || tool.toolName !== 'ask_user') continue
    // `input-available` means the arguments are complete and no result
    // has been added yet: exactly the window where an answer is owed.
    if (tool.state !== 'input-available' || !tool.toolCallId) continue
    const { question } = readQuestion(tool.input)
    if (!question) continue
    return { toolCallId: tool.toolCallId, question }
  }
  return null
}
