// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Connect your AI": the one way into every AI surface.
 *
 * Pairlens does not sell inference. The assistant, research and every "Build
 * with AI" button run on a provider the user brings, and this dialog is where
 * they bring it. It is organized by what a person HAS rather than by plugin:
 *
 *   - A ChatGPT plan, in the desktop app: a sign-in at OpenAI, and requests
 *     count against the plan (`chatgpt-view.tsx`).
 *   - An OpenRouter account, or five minutes to make one: one sign-in, no key
 *     to copy, and free models to start on.
 *   - An API key from OpenAI, Anthropic, Google, xAI, Groq or DeepSeek.
 *   - A model on their own machine.
 *
 * Web search is a second, optional capability (`ai:web-search`). It grounds
 * research in live sources and everything degrades to market data without it,
 * so it is one quiet row at the bottom of the first screen and never a step
 * between a person and their first answer.
 *
 * Providers are discovered, not listed: `isByokProvider` reads the manifest,
 * so a third-party inference or search plugin installed from the store shows
 * up here with no change to this file.
 *
 * Mounted once (`AiSetupDialogHost`, in `_terminal.tsx` above the shell
 * branch) and opened through `useAiSetupStore`, because it outlives whatever
 * opened it: connecting a model is exactly what removes the connect card.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ChevronLeft,
  ExternalLink,
  Globe,
  KeyRound,
  LockKeyhole,
  Monitor,
} from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { cn } from '@pairlens/ui/lib/utils'
import { AiConnected, connectedFrom } from './ai-connected'
import { ChatGptView } from './chatgpt-view'
import { Aside, Door, Go, Problem } from './connect-parts'
import { CourierTrack, CourierWaiting, assistantOn } from './courier-track'
import { useStartChatGptSignIn } from './use-chatgpt'
import {
  resetOpenRouterSignIn,
  startOpenRouterSignIn,
  useAiProviders,
  useOpenRouterCompletion,
  useOpenRouterSignIn,
} from './use-ai-connect'
import { useAiChoice } from './use-ai-choice'
import { useAiName } from './use-ai-name'
import type { PluginManifest } from '@pairlens/plugin-system'
import type { FormEvent, RefObject } from 'react'
import type { ConnectedFrom } from './ai-connected'
import type { WaitingHandle } from './courier-track'

import type { AiProviderRow } from './use-ai-connect'
import type { AiSetupTarget } from '@/stores/ai-setup-store'
import type { ByokCapability } from '@/lib/plugins/byok-providers'
import { ABOUT, toast } from '@/lib/messages'
import { SecretEye } from '@/components/chrome/secret-input'
import { pluginIconSrc } from '@/components/plugins/plugin-brand'
import { PluginMark } from '@/components/plugins/plugin-mark'
import { ConfigFieldInput } from '@/components/config-field-input'
import { VaultEnrollmentDialog } from '@/components/security/vault-enrollment-dialog'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { api, queryKeys } from '@/lib/api'
import { track } from '@/lib/analytics-events'
import { isStandalone, openExternalUrl } from '@/lib/platform'
import { usePairlens } from '@/lib/pairlens-provider'
import { useLocalized } from '@/lib/plugin-text'
import { getLedgerEntry, setLedgerEnabled } from '@/lib/plugins/plugin-ledger'
import {
  deletePluginSecrets,
  usePluginSecretTier,
  withStoredSecrets,
} from '@/lib/plugins/plugin-secrets'
import {
  computeUngrantedHostList,
  grantNetworkHosts,
  isDesktopNetworkGoverned,
} from '@/lib/plugins/network-grants'
import { useVaultState } from '@/lib/security/vault/vault-session'
import {
  cancelChatGptSignIn,
  useChatGptSignInState,
} from '@/lib/ai/chatgpt-sign-in'
import { connectAiProvider } from '@/lib/ai/connect-provider'
import { answerWith } from '@/lib/ai/ai-choice'
import {
  AI_PROVIDER_INFO,
  CHATGPT_PLUGIN_ID,
  LOCAL_PLUGIN_ID,
  OPENROUTER_PLUGIN_ID,
  cleanBaseUrl,
} from '@/lib/ai/provider-catalog'
import { verifyAiProvider } from '@/lib/ai/verify-provider'
import { courier } from '@/lib/motion/courier'
import { useAiSetupStore } from '@/stores/ai-setup-store'
import { useAssistantConversationsStore } from '@/stores/assistant-conversations-store'

/** Where the page about plans, keys and local models lives. */
export const AI_DOCS_URL = 'https://pairlens.finance/docs/ai-providers'
export const AI_SUBSCRIPTIONS_DOCS_URL =
  'https://pairlens.finance/docs/use-your-ai-subscription'

/**
 * Grant key for a model server the user typed in. The colon makes it unusable
 * as a plugin id, so it can never collide with a plugin's own grant.
 */
const AI_ENDPOINT_GRANT_KEY = 'core:ai-endpoint'

/** Where there is a keyboard, the field is ready for it. */
const hasKeys = () => window.innerWidth >= 768

type View =
  | { kind: 'home' }
  | { kind: 'keys' }
  | { kind: 'search' }
  | { kind: 'chatgpt' }
  | { kind: 'openrouter' }
  | { kind: 'provider'; id: string; capability: ByokCapability }
  | { kind: 'connected'; id: string }

type AbandonStep =
  'home' | 'keys' | 'provider' | 'chatgpt' | 'openrouter' | 'search'

function viewFor(target: AiSetupTarget): View {
  if (target.startsWith('provider:'))
    return {
      kind: 'provider',
      id: target.slice('provider:'.length),
      capability: 'ai:inference',
    }
  if (target.startsWith('connected:'))
    return { kind: 'connected', id: target.slice('connected:'.length) }
  switch (target) {
    case 'keys':
      return { kind: 'keys' }
    case 'search':
      return { kind: 'search' }
    case 'chatgpt':
      return { kind: 'chatgpt' }
    case 'openrouter':
      return { kind: 'openrouter' }
    case 'local':
      return {
        kind: 'provider',
        id: LOCAL_PLUGIN_ID,
        capability: 'ai:inference',
      }
    default:
      return { kind: 'home' }
  }
}

function isLoopback(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost')
  )
}

export function AiConnectDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const { pluginManager, notifyPluginStateChange } = usePairlens()
  const { localizedText } = useLocalized()
  const aiName = useAiName()
  const queryClient = useQueryClient()
  const target = useAiSetupStore((s) => s.target)
  const surface = useAiSetupStore((s) => s.surface)
  const openCount = useAiSetupStore((s) => s.openCount)
  const forQuestion = useAiSetupStore((s) => s.forQuestion)

  const models = useAiProviders('ai:inference')
  const searches = useAiProviders('ai:web-search')
  const conversation = useAssistantConversationsStore((s) => s.activeId)
  const answering = useAiChoice(conversation)?.provider
  const active = answering?.manifest ?? null
  // An AI that searches the web itself needs nothing added.
  const ownSearch = answering?.searchWeb ? answering.manifest : null
  const tier = usePluginSecretTier()
  const vault = useVaultState()
  const vaultSealed = vault.enrolled && !vault.unlocked

  const [view, setView] = useState<View>({ kind: 'home' })
  const [draft, setDraft] = useState<Record<string, unknown>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [enrollOpen, setEnrollOpen] = useState(false)
  /** Whether anything was connected during this opening of the dialog. */
  const connectedRef = useRef(false)
  const fieldRef = useRef<HTMLInputElement>(null)
  const trackRef = useRef<HTMLSpanElement>(null)
  /** The strip a sign-in waits on. */
  const waitingRef = useRef<WaitingHandle>(null)
  const landedRef = useRef<ConnectedFrom | null>(null)

  const close = useCallback(() => onOpenChange(false), [onOpenChange])

  /** Every way in ends on the same screen, starting from this assistant. */
  const showConnected = useCallback((id: string, assistant: Element | null) => {
    connectedRef.current = true
    landedRef.current = connectedFrom(assistant)
    const setup = useAiSetupStore.getState()
    setup.open({
      target: `connected:${id}`,
      surface: setup.surface,
      forQuestion: setup.forQuestion,
    })
  }, [])

  /**
   * A sign-in ends in the browser, so it can end with this dialog closed. It
   * opens for the answer then: that is what the user went there for.
   */
  const signedIn = useCallback(
    async (id: string) => {
      connectedRef.current = true
      const strip = waitingRef.current
      const wasOpen = useAiSetupStore.getState().isOpen
      await strip?.accept()
      // Closed while the logo was still on its way: they have seen enough,
      // unless there is a note about their plan to read.
      const closed = wasOpen && !useAiSetupStore.getState().isOpen
      if (closed && id !== CHATGPT_PLUGIN_ID) return
      showConnected(id, strip?.home() ?? null)
    },
    [showConnected],
  )
  const openRouterSignedIn = useCallback(
    () => signedIn(OPENROUTER_PLUGIN_ID),
    [signedIn],
  )
  const openRouter = useOpenRouterSignIn(openRouterSignedIn)
  useOpenRouterCompletion(openRouterSignedIn)

  const chatgpt = useChatGptSignInState()
  const startChatGpt = useStartChatGptSignIn()
  useEffect(() => {
    if (chatgpt.phase === 'connected') void signedIn(CHATGPT_PLUGIN_ID)
  }, [chatgpt.phase, signedIn])

  const providerOf = useCallback(
    (id: string, capability: ByokCapability): AiProviderRow | null =>
      (capability === 'ai:inference' ? models : searches).find(
        (p) => p.manifest.id === id,
      ) ?? null,
    [models, searches],
  )

  const showProvider = useCallback(
    (row: AiProviderRow, capability: ByokCapability) => {
      // The key is not in the ledger: it comes from the secret store.
      const saved = withStoredSecrets(
        row.manifest.id,
        getLedgerEntry(row.manifest.id)?.config ?? {},
      )
      const next: Record<string, unknown> = {}
      for (const [key, field] of Object.entries(row.manifest.config)) {
        next[key] =
          saved[key] ?? field.default ?? (field.type === 'boolean' ? false : '')
      }
      setDraft(next)
      setError(null)
      setView({ kind: 'provider', id: row.manifest.id, capability })
    },
    [],
  )

  // Every opening starts where it was asked to, never on a half-filled form
  // left over from the last one.
  const showProviderRef = useRef(showProvider)
  showProviderRef.current = showProvider
  const providerOfRef = useRef(providerOf)
  providerOfRef.current = providerOf
  useEffect(() => {
    if (!open) return
    const next = viewFor(target)
    connectedRef.current = next.kind === 'connected'
    setError(null)
    setCode('')
    // Opened ON the sign-in means a button already started it, inside its own
    // click (the consent tab has to be opened there). Leave it running.
    if (next.kind !== 'openrouter') resetOpenRouterSignIn()
    if (next.kind !== 'chatgpt') cancelChatGptSignIn()
    if (next.kind === 'provider') {
      const row = providerOfRef.current(next.id, next.capability)
      if (row) showProviderRef.current(row, next.capability)
      else setView({ kind: 'home' })
      return
    }
    setView(next)
    // openCount re-runs this for a second open on the same target
  }, [open, openCount, target])

  const goHome = useCallback(() => {
    setError(null)
    setDraft({})
    resetOpenRouterSignIn()
    cancelChatGptSignIn()
    setView({ kind: 'home' })
  }, [])

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next && !connectedRef.current && view.kind !== 'connected') {
        const step: AbandonStep = view.kind
        track('ai_connect_abandoned', { last_step: step })
      }
      onOpenChange(next)
    },
    [onOpenChange, view.kind],
  )

  const choose = useCallback(
    (
      option: 'chatgpt' | 'openrouter' | 'key' | 'local' | 'search',
      pluginId?: string,
    ) => {
      track('ai_connect_option_selected', {
        option,
        surface,
        ...(pluginId ? { plugin_id: pluginId } : {}),
      })
    },
    [surface],
  )

  const selected =
    view.kind === 'provider' ? providerOf(view.id, view.capability) : null
  const selectedInfo = selected ? AI_PROVIDER_INFO[selected.manifest.id] : null
  const isLocal = selectedInfo?.local === true

  /** Tries the key, and says what is wrong with it, or null when it works. */
  const attempt = useCallback(
    async (manifest: PluginManifest): Promise<string | null> => {
      const provider = aiName(manifest)
      if (view.kind !== 'provider') return null

      // A cleared optional field has to be absent, not ''. Providers read
      // their config as `config[key] ?? default`, and `??` treats '' as a
      // value: an emptied Model box would be sent as the model name.
      const config: Record<string, unknown> = {}
      for (const [key, field] of Object.entries(manifest.config)) {
        const value = draft[key]
        // A secret stays in the config even when blank: that is what tells
        // activation and the secret store "no key" rather than "the old one".
        if (
          !field.required &&
          field.type !== 'secret' &&
          typeof value === 'string' &&
          !value.trim()
        ) {
          continue
        }
        config[key] = typeof value === 'string' ? value.trim() : value
      }

      if (isLocal) {
        const base = cleanBaseUrl(config['baseUrl'])
        let url: URL
        try {
          url = new URL(base)
        } catch {
          return t('aiConnect.error.badUrl')
        }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
          return t('aiConnect.error.badUrl')
        }
        config['baseUrl'] = base
        // The desktop webview only reaches hosts its CSP lists. Loopback is
        // in the baseline; any other host the user typed is theirs to
        // allow, and the widened policy applies on the next load.
        if (isDesktopNetworkGoverned() && !isLoopback(url.hostname)) {
          if (url.protocol !== 'https:') {
            return t('aiConnect.error.desktopHttp')
          }
          const missing = await computeUngrantedHostList([url.hostname])
          if (missing.length > 0) {
            await grantNetworkHosts(AI_ENDPOINT_GRANT_KEY, [url.hostname])
            return t('aiConnect.error.desktopReload', { host: url.hostname })
          }
        }
      }

      const outcome = await verifyAiProvider(manifest.id, config)
      if (outcome.status === 'rejected') {
        return outcome.detail
          ? t('aiConnect.error.rejectedDetail', {
              provider,
              detail: outcome.detail,
            })
          : t('aiConnect.error.rejected', { provider })
      }
      if (outcome.status === 'unreachable') {
        return isStandalone
          ? t('aiConnect.error.unreachable')
          : t('aiConnect.error.unreachableBrowser', {
              origin: window.location.origin,
            })
      }
      if (outcome.status === 'no-models') {
        return t('aiConnect.error.noModels')
      }
      // A local server has no default model: take the first it lists.
      if (
        isLocal &&
        outcome.status === 'ok' &&
        !String(config['model'] ?? '').trim()
      ) {
        config['model'] = outcome.models[0]
      }

      await connectAiProvider(
        { pluginManager, notifyPluginStateChange },
        {
          manifest,
          config,
          capability: view.capability,
          method: isLocal ? 'local' : 'key',
        },
      )
      return null
    },
    [aiName, view, draft, isLocal, pluginManager, notifyPluginStateChange, t],
  )

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault()
      if (!selected || view.kind !== 'provider' || busy) return
      const { manifest } = selected

      if (vaultSealed) {
        setUnlockOpen(true)
        return
      }

      for (const [key, field] of Object.entries(manifest.config)) {
        if (!field.required) continue
        if (String(draft[key] ?? '').trim() !== '') continue
        setError(
          t('pluginStore.fieldRequired', {
            label: localizedText(field.label) ?? key,
          }),
        )
        return
      }

      setBusy(true)
      setError(null)
      // The key sets off with the press, and runs until there is an answer.
      const run = trackRef.current
        ? courier(trackRef.current, fieldRef.current)
        : null
      let problem: string | null
      try {
        problem = await attempt(manifest)
      } catch (err) {
        // A config that can never work fails here, in `initialize`.
        problem =
          err instanceof Error
            ? err.message
            : t('pluginStore.configurationFailed')
      }
      if (problem !== null) {
        await run?.reject()
        setBusy(false)
        setError(problem)
        return
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.pluginStates() })
      connectedRef.current = true
      await run?.accept()
      setBusy(false)
      if (selected.connected) {
        // Another key or model for one that was already in: that is a save.
        toast.success(
          t('aiProviders.connectedToast', { provider: aiName(manifest) }),
          ABOUT.assistant,
        )
        close()
      } else if (useAiSetupStore.getState().isOpen) {
        showConnected(manifest.id, assistantOn(trackRef.current))
      }
    },
    [
      selected,
      view,
      busy,
      vaultSealed,
      draft,
      attempt,
      queryClient,
      localizedText,
      aiName,
      close,
      showConnected,
      t,
    ],
  )

  const disconnect = useCallback(
    async (manifest: PluginManifest) => {
      setBusy(true)
      try {
        await pluginManager.deactivatePlugin(manifest.id)
        setLedgerEnabled(manifest.id, false)
        // Disconnecting forgets the key. Someone who only wants a different
        // provider to answer picks it; this is for taking a key off a device.
        await deletePluginSecrets(manifest.id)
        void api
          .setPluginState({
            pluginId: manifest.id,
            enabled: false,
            config: getLedgerEntry(manifest.id)?.config ?? {},
          })
          .catch(() => {})
        notifyPluginStateChange()
        void queryClient.invalidateQueries({
          queryKey: queryKeys.pluginStates(),
        })
        goHome()
      } finally {
        setBusy(false)
      }
    },
    [pluginManager, notifyPluginStateChange, queryClient, goHome],
  )

  const keyProviders = models.filter((p) => {
    const info = AI_PROVIDER_INFO[p.manifest.id]
    return info?.local !== true && info?.signIn !== true
  })
  const chatgptProvider =
    models.find((p) => p.manifest.id === CHATGPT_PLUGIN_ID) ?? null
  const localProvider =
    models.find((p) => p.manifest.id === LOCAL_PLUGIN_ID) ?? null
  const openRouterInstalled = models.some(
    (p) => p.manifest.id === OPENROUTER_PLUGIN_ID,
  )
  const connectedModels = models.filter((p) => p.connected)
  const connectedSearch = searches
    .filter((p) => p.connected)
    .map((p) => p.manifest)
  const searching =
    connectedSearch.length > 0 ? connectedSearch : ownSearch ? [ownSearch] : []

  const keyUrl = selected
    ? (selectedInfo?.keyUrl ??
      (isLocal ? AI_DOCS_URL : selected.manifest.homepage))
    : undefined

  let title: string
  let description: string
  const forSearch =
    view.kind === 'search' ||
    (view.kind === 'provider' && view.capability === 'ai:web-search')
  if (view.kind === 'provider' && isLocal) {
    title = t('aiConnect.local.title')
    description = t('aiConnect.local.description')
  } else if (view.kind === 'keys' || (view.kind === 'provider' && !forSearch)) {
    title = t('aiConnect.key.title')
    description = t('aiConnect.keysDescription')
  } else if (forSearch) {
    title = t('aiProviders.stepSearch')
    description =
      ownSearch && connectedSearch.length === 0
        ? t('aiProviders.searchHintOwn', { provider: aiName(ownSearch) })
        : t('aiProviders.searchHint')
  } else if (view.kind === 'chatgpt') {
    title = 'ChatGPT'
    description = t('aiConnect.chatgpt.description')
  } else if (view.kind === 'openrouter') {
    title = t('aiConnect.openrouter.title')
    description = t('aiConnect.openrouter.description')
  } else {
    title = t('aiConnect.title')
    description = t('aiConnect.description')
  }

  const storageNote = selected
    ? isLocal
      ? t('aiConnect.storage.local')
      : tier === 'keychain'
        ? t('aiConnect.storage.keychain', {
            provider: aiName(selected.manifest),
          })
        : tier === 'vault'
          ? t('aiConnect.storage.vault', {
              provider: aiName(selected.manifest),
            })
          : t('aiConnect.storage.device', {
              provider: aiName(selected.manifest),
            })
    : null

  const signIn = openRouter.state

  const searchDone =
    view.kind === 'connected' && searches.some((p) => p.manifest.id === view.id)
  const done =
    view.kind === 'connected'
      ? providerOf(view.id, searchDone ? 'ai:web-search' : 'ai:inference')
      : null

  /** What the chosen provider asks for: the field to run the key from first. */
  const fields = selected ? Object.entries(selected.manifest.config) : []
  const main =
    fields.find(([, field]) => field.required && field.type === 'secret') ??
    fields.find(([, field]) => field.required) ??
    fields.at(0)
  const rest = fields.filter((entry) => entry !== main)
  const logo = selected
    ? pluginIconSrc(selected.manifest.id, selected.manifest.icon)
    : undefined
  const waiting =
    signIn.phase === 'idle' ||
    signIn.phase === 'waiting' ||
    signIn.phase === 'finishing'

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          className={cn(
            'ai-connect bg-solid text-solid-foreground flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-y-auto rounded-[24px] p-5 sm:max-w-[480px]',
            done && 'ai-connect-done bg-field-iris p-0 text-ink',
          )}
          data-testid="ai-connect-dialog"
        >
          {done ? (
            <AiConnected
              capability={searchDone ? 'ai:web-search' : 'ai:inference'}
              forQuestion={forQuestion}
              from={landedRef}
              key={done.manifest.id}
              manifest={done.manifest}
              onLeave={close}
            />
          ) : (
            <>
              <DialogTitle className="flex items-start gap-1.5 pr-9 text-[34px] leading-[0.95] font-bold tracking-[-0.06em] text-balance">
                {view.kind !== 'home' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="-mt-px -ml-2 size-9 rounded-[11px] [&_svg]:size-6"
                    aria-label={t('common.back')}
                    onClick={goHome}
                  >
                    <ChevronLeft strokeWidth={2.5} />
                  </Button>
                )}
                {title}
              </DialogTitle>
              <DialogDescription className="mt-2.5 text-[14.5px] leading-[1.4] font-medium text-pretty text-foreground">
                {description}
              </DialogDescription>

              <div
                className="ai-connect-step mt-4 flex flex-col gap-4"
                data-step={view.kind === 'home' ? 'home' : 'in'}
                key={
                  view.kind === 'provider' || view.kind === 'search'
                    ? 'keys'
                    : view.kind
                }
              >
                {view.kind === 'home' && (
                  <>
                    <div className="flex flex-col gap-[5px]">
                      {chatgptProvider && (
                        <Door
                          testId="ai-connect-chatgpt"
                          siwc
                          logo={pluginIconSrc(
                            CHATGPT_PLUGIN_ID,
                            chatgptProvider.manifest.icon,
                          )}
                          title={t('aiConnect.chatgpt.title')}
                          detail={t('aiConnect.chatgpt.description')}
                          onClick={() => {
                            choose('chatgpt', CHATGPT_PLUGIN_ID)
                            if (!chatgptProvider.connected) void startChatGpt()
                            setView({ kind: 'chatgpt' })
                          }}
                        />
                      )}
                      {openRouterInstalled && (
                        <Door
                          testId="ai-connect-openrouter"
                          logo={pluginIconSrc(OPENROUTER_PLUGIN_ID)}
                          title={t('aiConnect.openrouter.title')}
                          detail={t('aiConnect.openrouter.description')}
                          onClick={() => {
                            choose('openrouter', OPENROUTER_PLUGIN_ID)
                            startOpenRouterSignIn()
                            setView({ kind: 'openrouter' })
                          }}
                        />
                      )}
                      <Door
                        testId="ai-connect-keys"
                        icon={<KeyRound />}
                        title={t('aiConnect.key.title')}
                        detail={t('aiConnect.key.description')}
                        onClick={() => {
                          choose('key')
                          setView({ kind: 'keys' })
                        }}
                      />
                      {localProvider && (
                        <Door
                          testId="ai-connect-local"
                          icon={<Monitor />}
                          title={t('aiConnect.local.title')}
                          detail={t('aiConnect.local.description')}
                          onClick={() => {
                            choose('local', LOCAL_PLUGIN_ID)
                            showProvider(localProvider, 'ai:inference')
                          }}
                        />
                      )}
                    </div>

                    {connectedModels.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[13px] font-semibold">
                          {t('aiProviders.connected')}
                        </p>
                        <ul className="-mx-2">
                          {connectedModels.map((row) => (
                            <li
                              key={row.manifest.id}
                              className="flex min-h-12 items-center gap-3 rounded-xl pr-1 pl-2 hover:bg-well"
                            >
                              <PluginMark
                                id={row.manifest.id}
                                icon={row.manifest.icon}
                                size={30}
                              />
                              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                                {aiName(row.manifest)}
                              </span>
                              {active?.id === row.manifest.id ? (
                                <span className="flex items-center gap-1.5 px-2 text-[13px] font-semibold">
                                  <Check className="size-4" strokeWidth={2.5} />
                                  {t('aiConnect.answering')}
                                </span>
                              ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    answerWith(
                                      row.manifest.id,
                                      pluginManager,
                                      conversation,
                                    )
                                    track('ai_provider_selected', {
                                      capability: 'ai:inference',
                                      plugin_id: row.manifest.id,
                                    })
                                  }}
                                >
                                  {t('aiConnect.use')}
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  row.manifest.id === CHATGPT_PLUGIN_ID
                                    ? setView({ kind: 'chatgpt' })
                                    : showProvider(row, 'ai:inference')
                                }
                              >
                                {t('aiConnect.edit')}
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-col items-start gap-2.5">
                      {searches.length > 0 && (
                        <Aside
                          data-testid="ai-connect-search"
                          onClick={() => {
                            choose('search')
                            setView({ kind: 'search' })
                          }}
                        >
                          <Globe />
                          {searching.length > 0
                            ? t('aiConnect.searchConnected', {
                                provider: searching.map(aiName).join(', '),
                              })
                            : t('aiConnect.searchAdd')}
                        </Aside>
                      )}
                      <Aside
                        onClick={() =>
                          void openExternalUrl(AI_SUBSCRIPTIONS_DOCS_URL)
                        }
                      >
                        <ExternalLink />
                        {chatgptProvider
                          ? t('aiConnect.subscriptionHintDesktop')
                          : t('aiConnect.subscriptionHint')}
                      </Aside>
                    </div>
                  </>
                )}

                {(view.kind === 'keys' ||
                  view.kind === 'search' ||
                  (view.kind === 'provider' && !isLocal)) && (
                  <Providers
                    chosen={selected?.manifest.id ?? null}
                    disabled={busy}
                    key={forSearch ? 'search' : 'keys'}
                    rows={forSearch ? searches : keyProviders}
                    onPick={(row) => {
                      choose(forSearch ? 'search' : 'key', row.manifest.id)
                      showProvider(
                        row,
                        forSearch ? 'ai:web-search' : 'ai:inference',
                      )
                    }}
                  />
                )}

                {view.kind === 'provider' && selected && (
                  <form
                    className="flex flex-col gap-3.5"
                    key={selected.manifest.id}
                    onSubmit={handleSubmit}
                  >
                    {main ? (
                      <div>
                        <div className="mb-1.5 flex items-baseline justify-between gap-3">
                          <label
                            className="text-[13.5px] font-semibold"
                            htmlFor="ai-connect-main"
                          >
                            {localizedText(main[1].label) ?? main[0]}
                          </label>
                          {keyUrl ? (
                            <Aside onClick={() => void openExternalUrl(keyUrl)}>
                              <ExternalLink />
                              {isLocal
                                ? t('aiConnect.local.guide')
                                : t('aiProviders.getKey')}
                            </Aside>
                          ) : null}
                        </div>
                        <KeyField
                          busy={busy}
                          fieldRef={fieldRef}
                          logo={isLocal ? undefined : logo}
                          onChange={(value) =>
                            setDraft((prev) => ({ ...prev, [main[0]]: value }))
                          }
                          secret={main[1].type === 'secret'}
                          trackRef={trackRef}
                          value={String(draft[main[0]] ?? '')}
                        />
                      </div>
                    ) : null}

                    {error && <Problem>{error}</Problem>}

                    {rest.map(([key, field]) => (
                      <ConfigFieldInput
                        key={key}
                        fieldKey={key}
                        field={field}
                        value={draft[key]}
                        disabled={busy}
                        onChange={(value) =>
                          setDraft((prev) => ({ ...prev, [key]: value }))
                        }
                      />
                    ))}

                    <div className="flex items-center gap-3.5 pt-1">
                      {vaultSealed ? (
                        <>
                          <Go onClick={() => setUnlockOpen(true)}>
                            <LockKeyhole className="size-5" />
                            {t('security.vault.sealedBannerAction')}
                          </Go>
                          <p className="text-[12.5px] leading-[1.35] font-medium">
                            {t('aiConnect.vaultLocked')}
                          </p>
                        </>
                      ) : (
                        <>
                          <Go disabled={busy} type="submit">
                            {t('aiProviders.connect')}
                          </Go>
                          <p className="text-[12.5px] leading-[1.35] font-medium">
                            {storageNote}{' '}
                            {!isLocal && tier === 'device' && (
                              <button
                                type="button"
                                className="font-semibold underline underline-offset-2 hover:decoration-2"
                                onClick={() => setEnrollOpen(true)}
                              >
                                {t('aiConnect.storage.protect')}
                              </button>
                            )}
                          </p>
                        </>
                      )}
                    </div>
                    {selected.connected && (
                      <Aside
                        className="self-start"
                        disabled={busy}
                        onClick={() => void disconnect(selected.manifest)}
                      >
                        {t('accounts.disconnect')}
                      </Aside>
                    )}
                  </form>
                )}

                {view.kind === 'chatgpt' && chatgptProvider && (
                  <ChatGptView
                    manifest={chatgptProvider.manifest}
                    connected={chatgptProvider.connected}
                    onUseKey={() => {
                      cancelChatGptSignIn()
                      setView({ kind: 'keys' })
                    }}
                    onDisconnect={disconnect}
                    waitingRef={waitingRef}
                  />
                )}

                {view.kind === 'openrouter' && (
                  <div
                    className="flex flex-col gap-4"
                    data-testid="ai-connect-openrouter-view"
                  >
                    {waiting && (
                      <CourierWaiting
                        logo={pluginIconSrc(OPENROUTER_PLUGIN_ID)}
                        ref={waitingRef}
                      />
                    )}
                    {signIn.phase === 'waiting' && (
                      <>
                        <div>
                          <p className="text-[15px] font-semibold">
                            {t('aiConnect.openrouter.waitingTitle')}
                          </p>
                          <p className="mt-1 text-sm leading-[1.4] font-medium">
                            {signIn.blocked
                              ? t('aiConnect.openrouter.blocked')
                              : t('aiConnect.openrouter.waitingBody')}
                          </p>
                        </div>
                        <Go
                          className="self-start"
                          nativeButton={false}
                          render={
                            // A real link, so it works where a scripted window is
                            // blocked. The callback tab does the rest.
                            <a
                              href={signIn.url}
                              target="_blank"
                              rel="noreferrer"
                            />
                          }
                        >
                          {t('aiConnect.openrouter.reopen')}
                        </Go>
                      </>
                    )}

                    {signIn.phase === 'paste' && (
                      <form
                        className="flex flex-col gap-3.5"
                        onSubmit={(event) => {
                          event.preventDefault()
                          void openRouter.submitCode(code)
                        }}
                      >
                        <p className="text-sm leading-[1.4] font-medium">
                          {t('aiConnect.openrouter.pasteBody')}
                        </p>
                        <div>
                          <label
                            htmlFor="openrouter-code"
                            className="mb-1.5 block text-[13.5px] font-semibold"
                          >
                            {t('aiConnect.openrouter.codeLabel')}
                          </label>
                          <div className="ai-key-field">
                            <input
                              id="openrouter-code"
                              autoComplete="off"
                              spellCheck={false}
                              value={code}
                              onChange={(event) => setCode(event.target.value)}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <Go type="submit" disabled={!code.trim()}>
                            {t('aiProviders.connect')}
                          </Go>
                          <Aside
                            onClick={() => void openExternalUrl(signIn.url)}
                          >
                            <ExternalLink />
                            {t('aiConnect.openrouter.reopen')}
                          </Aside>
                        </div>
                      </form>
                    )}

                    {signIn.phase === 'error' && (
                      <>
                        <Problem>
                          {signIn.reason === 'expired'
                            ? t('aiConnect.openrouter.expired')
                            : t('aiConnect.openrouter.failed')}
                        </Problem>
                        <div className="flex items-center gap-4">
                          <Go onClick={startOpenRouterSignIn}>
                            {t('copilot.retry')}
                          </Go>
                          <Aside onClick={() => setView({ kind: 'keys' })}>
                            {t('aiConnect.key.title')}
                          </Aside>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <VaultUnlockDialog open={unlockOpen} onOpenChange={setUnlockOpen} />
      <VaultEnrollmentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
    </>
  )
}

/** Every provider that takes a key. The one you press asks for it below. */
function Providers({
  rows,
  chosen,
  disabled,
  onPick,
}: {
  rows: Array<AiProviderRow>
  chosen: string | null
  disabled: boolean
  onPick: (row: AiProviderRow) => void
}) {
  const { t } = useTranslation()
  const { pluginDescription } = useLocalized()
  const aiName = useAiName()
  // The order they were first shown in. One that connects would go to the
  // front, under the eyes of whoever is watching its key.
  const [order] = useState(() => rows.map((row) => row.manifest.id))
  const place = (row: AiProviderRow) => {
    const at = order.indexOf(row.manifest.id)
    return at === -1 ? order.length : at
  }

  if (rows.length === 0) {
    return (
      <p className="text-sm font-medium">{t('aiProviders.noneInstalled')}</p>
    )
  }

  const picked = rows.find((row) => row.manifest.id === chosen)
  return (
    <div>
      <div className="ai-providers">
        {[...rows]
          .sort((a, b) => place(a) - place(b))
          .map((row) => (
            <button
              aria-pressed={row.manifest.id === chosen}
              className="ai-provider"
              data-testid={`ai-provider-${row.manifest.id}`}
              disabled={disabled}
              key={row.manifest.id}
              onClick={() => onPick(row)}
              title={pluginDescription(row.manifest)}
              type="button"
            >
              <PluginMark
                id={row.manifest.id}
                icon={row.manifest.icon}
                size={30}
              />
              {aiName(row.manifest)}
              {row.connected ? (
                <small>
                  <Check
                    aria-label={t('aiProviders.connected')}
                    className="size-4"
                    strokeWidth={2.75}
                  />
                </small>
              ) : AI_PROVIDER_INFO[row.manifest.id]?.freeTier ? (
                <small>{t('aiConnect.free')}</small>
              ) : null}
            </button>
          ))}
      </div>
      {picked ? (
        <p className="mt-2.5 text-[13px] leading-[1.4] font-medium">
          {pluginDescription(picked.manifest)}
        </p>
      ) : null}
    </div>
  )
}

/** Where the key goes in, and the track it runs on while it is checked. */
function KeyField({
  value,
  secret,
  busy,
  logo,
  fieldRef,
  trackRef,
  onChange,
}: {
  value: string
  secret: boolean
  busy: boolean
  logo?: string
  fieldRef: RefObject<HTMLInputElement | null>
  trackRef: RefObject<HTMLSpanElement | null>
  onChange: (value: string) => void
}) {
  const [shown, setShown] = useState(false)
  const open = shown && !busy
  return (
    <div className="ai-key-field">
      <input
        autoComplete="off"
        autoFocus={hasKeys()}
        data-secret={secret ? '' : undefined}
        id="ai-connect-main"
        onChange={(event) => onChange(event.target.value)}
        readOnly={busy}
        ref={fieldRef}
        spellCheck={false}
        type={secret && !open ? 'password' : 'text'}
        value={value}
      />
      <CourierTrack logo={logo} ref={trackRef} />
      {secret && !busy ? (
        <SecretEye
          className="absolute inset-y-0 right-2 w-11 text-solid/70 hover:text-solid focus-visible:ring-field-iris"
          onToggle={() => setShown((was) => !was)}
          open={open}
        />
      ) : null}
    </div>
  )
}

/** The dialog's one mount, in `_terminal.tsx` above the desktop/mobile branch. */
export function AiSetupDialogHost() {
  const isOpen = useAiSetupStore((s) => s.isOpen)
  const setOpen = useAiSetupStore((s) => s.setOpen)
  return <AiConnectDialog open={isOpen} onOpenChange={setOpen} />
}
