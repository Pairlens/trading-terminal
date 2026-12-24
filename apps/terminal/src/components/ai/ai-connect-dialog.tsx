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
  ArrowLeft,
  Check,
  ChevronRight,
  Cpu,
  ExternalLink,
  Globe,
  KeyRound,
  LockKeyhole,
} from 'lucide-react'

import { Badge } from '@pairlens/ui/components/ui/badge'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Input } from '@pairlens/ui/components/ui/input'
import { Spinner } from '@pairlens/ui/components/ui/spinner'
import { ChatGptView } from './chatgpt-view'
import { planNoticeSeen, useStartChatGptSignIn } from './use-chatgpt'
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
import type { FormEvent, ReactNode } from 'react'

import type { AiProviderRow } from './use-ai-connect'
import type { AiSetupTarget } from '@/stores/ai-setup-store'
import type { ByokCapability } from '@/lib/plugins/byok-providers'
import { ABOUT, toast } from '@/lib/messages'
import { PluginBrandTile } from '@/components/plugins/plugin-icon'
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

type View =
  | { kind: 'home' }
  | { kind: 'keys' }
  | { kind: 'search' }
  | { kind: 'chatgpt' }
  | { kind: 'openrouter' }
  | { kind: 'provider'; id: string; capability: ByokCapability }

type AbandonStep =
  'home' | 'keys' | 'provider' | 'chatgpt' | 'openrouter' | 'search'

function viewFor(target: AiSetupTarget): View {
  if (target.startsWith('provider:'))
    return {
      kind: 'provider',
      id: target.slice('provider:'.length),
      capability: 'ai:inference',
    }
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

/** A full-width choice: mark, two lines, chevron. */
function ChoiceRow({
  mark,
  title,
  description,
  trailing,
  onClick,
  testId,
}: {
  mark: ReactNode
  title: ReactNode
  description?: ReactNode
  trailing?: ReactNode
  onClick: () => void
  testId?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className="hover:bg-raised flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors"
    >
      {mark}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
          {title}
        </span>
        {description ? (
          <span className="text-muted-foreground line-clamp-2 block text-xs">
            {description}
          </span>
        ) : null}
      </span>
      {trailing ?? (
        <ChevronRight className="text-muted-foreground size-4 shrink-0" />
      )}
    </button>
  )
}

function IconMark({ children }: { children: ReactNode }) {
  return (
    <span className="bg-well text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
      {children}
    </span>
  )
}

function ProviderMark({ manifest }: { manifest: PluginManifest }) {
  return (
    <PluginBrandTile
      id={manifest.id}
      name={manifest.name}
      src={manifest.icon}
      size={36}
      iconSize={20}
      className="rounded-lg"
    />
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
  const { localizedText, pluginDescription } = useLocalized()
  const aiName = useAiName()
  const queryClient = useQueryClient()
  const target = useAiSetupStore((s) => s.target)
  const surface = useAiSetupStore((s) => s.surface)
  const openCount = useAiSetupStore((s) => s.openCount)

  const models = useAiProviders('ai:inference')
  const searches = useAiProviders('ai:web-search')
  const conversation = useAssistantConversationsStore((s) => s.activeId)
  const active = useAiChoice(conversation)?.provider.manifest ?? null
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

  const close = useCallback(() => onOpenChange(false), [onOpenChange])
  const openRouter = useOpenRouterSignIn(
    useCallback(() => {
      connectedRef.current = true
      close()
    }, [close]),
  )

  const chatgpt = useChatGptSignInState()
  const startChatGpt = useStartChatGptSignIn()
  const openSetup = useAiSetupStore((s) => s.open)
  // The sign-in ends in the browser, so it can end with this dialog closed.
  // The first time, the user is still owed the notice about their plan.
  useEffect(() => {
    if (chatgpt.phase !== 'connected') return
    connectedRef.current = true
    if (planNoticeSeen()) {
      cancelChatGptSignIn()
      close()
    } else if (open) {
      setView({ kind: 'chatgpt' })
    } else {
      openSetup({ target: 'chatgpt', surface })
    }
  }, [chatgpt.phase, open, close, openSetup, surface])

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
    connectedRef.current = false
    setError(null)
    setCode('')
    const next = viewFor(target)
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

  const back = useCallback(() => {
    if (view.kind === 'provider' && view.id !== LOCAL_PLUGIN_ID) {
      setError(null)
      setView(
        view.capability === 'ai:web-search'
          ? { kind: 'search' }
          : { kind: 'keys' },
      )
      return
    }
    goHome()
  }, [view, goHome])

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next && !connectedRef.current) {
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

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault()
      if (!selected || view.kind !== 'provider') return
      const { manifest } = selected
      const provider = aiName(manifest)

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

      setBusy(true)
      setError(null)
      try {
        if (isLocal) {
          const base = cleanBaseUrl(config['baseUrl'])
          let url: URL
          try {
            url = new URL(base)
          } catch {
            setError(t('aiConnect.error.badUrl'))
            return
          }
          if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            setError(t('aiConnect.error.badUrl'))
            return
          }
          config['baseUrl'] = base
          // The desktop webview only reaches hosts its CSP lists. Loopback is
          // in the baseline; any other host the user typed is theirs to
          // allow, and the widened policy applies on the next load.
          if (isDesktopNetworkGoverned() && !isLoopback(url.hostname)) {
            if (url.protocol !== 'https:') {
              setError(t('aiConnect.error.desktopHttp'))
              return
            }
            const missing = await computeUngrantedHostList([url.hostname])
            if (missing.length > 0) {
              await grantNetworkHosts(AI_ENDPOINT_GRANT_KEY, [url.hostname])
              setError(
                t('aiConnect.error.desktopReload', { host: url.hostname }),
              )
              return
            }
          }
        }

        const outcome = await verifyAiProvider(manifest.id, config)
        if (outcome.status === 'rejected') {
          setError(
            outcome.detail
              ? t('aiConnect.error.rejectedDetail', {
                  provider,
                  detail: outcome.detail,
                })
              : t('aiConnect.error.rejected', { provider }),
          )
          return
        }
        if (outcome.status === 'unreachable') {
          setError(
            isStandalone
              ? t('aiConnect.error.unreachable')
              : t('aiConnect.error.unreachableBrowser', {
                  origin: window.location.origin,
                }),
          )
          return
        }
        if (outcome.status === 'no-models') {
          setError(t('aiConnect.error.noModels'))
          return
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
        void queryClient.invalidateQueries({
          queryKey: queryKeys.pluginStates(),
        })
        connectedRef.current = true
        toast.success(
          t('aiProviders.connectedToast', { provider }),
          ABOUT.assistant,
        )
        close()
      } catch (err) {
        // A config that can never work fails here, in `initialize`.
        setError(
          err instanceof Error
            ? err.message
            : t('pluginStore.configurationFailed'),
        )
      } finally {
        setBusy(false)
      }
    },
    [
      selected,
      view,
      vaultSealed,
      draft,
      isLocal,
      pluginManager,
      notifyPluginStateChange,
      queryClient,
      localizedText,
      aiName,
      close,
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
  const connectedSearch = searches.filter((p) => p.connected)

  const keyUrl = selected
    ? (selectedInfo?.keyUrl ??
      (isLocal ? AI_DOCS_URL : selected.manifest.homepage))
    : undefined

  let title: string
  let description: string
  if (view.kind === 'provider' && selected) {
    title = aiName(selected.manifest)
    description = pluginDescription(selected.manifest)
  } else if (view.kind === 'keys') {
    title = t('aiConnect.key.title')
    description = t('aiConnect.keysDescription')
  } else if (view.kind === 'search') {
    title = t('aiProviders.stepSearch')
    description = t('aiProviders.searchHint')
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

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md" data-testid="ai-connect-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {view.kind !== 'home' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="-ml-1"
                  aria-label={t('common.back')}
                  onClick={back}
                >
                  <ArrowLeft className="size-4" />
                </Button>
              )}
              {title}
            </DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          {view.kind === 'home' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                {chatgptProvider && (
                  <ChoiceRow
                    testId="ai-connect-chatgpt"
                    mark={<ProviderMark manifest={chatgptProvider.manifest} />}
                    title={t('aiConnect.chatgpt.title')}
                    description={t('aiConnect.chatgpt.description')}
                    onClick={() => {
                      choose('chatgpt', CHATGPT_PLUGIN_ID)
                      if (!chatgptProvider.connected) void startChatGpt()
                      setView({ kind: 'chatgpt' })
                    }}
                  />
                )}
                {openRouterInstalled && (
                  <ChoiceRow
                    testId="ai-connect-openrouter"
                    mark={
                      <PluginBrandTile
                        id={OPENROUTER_PLUGIN_ID}
                        name="OpenRouter"
                        src="/posters/openrouter-inference.png"
                        size={36}
                        iconSize={20}
                        className="rounded-lg"
                      />
                    }
                    title={t('aiConnect.openrouter.title')}
                    description={t('aiConnect.openrouter.description')}
                    onClick={() => {
                      choose('openrouter', OPENROUTER_PLUGIN_ID)
                      startOpenRouterSignIn()
                      setView({ kind: 'openrouter' })
                    }}
                  />
                )}
                <ChoiceRow
                  testId="ai-connect-keys"
                  mark={
                    <IconMark>
                      <KeyRound className="size-4" />
                    </IconMark>
                  }
                  title={t('aiConnect.key.title')}
                  description={t('aiConnect.key.description')}
                  onClick={() => {
                    choose('key')
                    setView({ kind: 'keys' })
                  }}
                />
                {localProvider && (
                  <ChoiceRow
                    testId="ai-connect-local"
                    mark={
                      <IconMark>
                        <Cpu className="size-4" />
                      </IconMark>
                    }
                    title={t('aiConnect.local.title')}
                    description={t('aiConnect.local.description')}
                    onClick={() => {
                      choose('local', LOCAL_PLUGIN_ID)
                      showProvider(localProvider, 'ai:inference')
                    }}
                  />
                )}
              </div>

              {connectedModels.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <p className="text-muted-foreground text-xs font-medium">
                    {t('aiProviders.connected')}
                  </p>
                  {connectedModels.map((row) => {
                    const answering = active?.id === row.manifest.id
                    return (
                      <div
                        key={row.manifest.id}
                        className="flex items-center gap-2.5 rounded-lg border p-2"
                      >
                        <PluginBrandTile
                          id={row.manifest.id}
                          name={row.manifest.name}
                          src={row.manifest.icon}
                          size={28}
                          iconSize={16}
                          className="rounded-md"
                        />
                        <span className="min-w-0 flex-1 truncate text-sm">
                          {aiName(row.manifest)}
                        </span>
                        {answering ? (
                          <Badge variant="secondary" className="gap-1 py-0">
                            <Check className="size-3" />
                            {t('aiConnect.answering')}
                          </Badge>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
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
                          className="h-7 px-2 text-xs"
                          onClick={() =>
                            row.manifest.id === CHATGPT_PLUGIN_ID
                              ? setView({ kind: 'chatgpt' })
                              : showProvider(row, 'ai:inference')
                          }
                        >
                          {t('aiConnect.edit')}
                        </Button>
                      </div>
                    )
                  })}
                </div>
              )}

              {searches.length > 0 && (
                <button
                  type="button"
                  data-testid="ai-connect-search"
                  onClick={() => {
                    choose('search')
                    setView({ kind: 'search' })
                  }}
                  className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-left text-xs transition-colors"
                >
                  <Globe className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    {connectedSearch.length > 0
                      ? t('aiConnect.searchConnected', {
                          provider: connectedSearch
                            .map((p) => aiName(p.manifest))
                            .join(', '),
                        })
                      : t('aiConnect.searchAdd')}
                  </span>
                  <ChevronRight className="size-3.5 shrink-0" />
                </button>
              )}

              <button
                type="button"
                onClick={() => void openExternalUrl(AI_SUBSCRIPTIONS_DOCS_URL)}
                className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-left text-xs transition-colors"
              >
                <ExternalLink className="size-3.5 shrink-0" />
                <span className="min-w-0 flex-1">
                  {chatgptProvider
                    ? t('aiConnect.subscriptionHintDesktop')
                    : t('aiConnect.subscriptionHint')}
                </span>
              </button>
            </div>
          )}

          {(view.kind === 'keys' || view.kind === 'search') && (
            <ProviderList
              rows={view.kind === 'keys' ? keyProviders : searches}
              onPick={(row) => {
                const capability: ByokCapability =
                  view.kind === 'keys' ? 'ai:inference' : 'ai:web-search'
                choose(view.kind === 'keys' ? 'key' : 'search', row.manifest.id)
                showProvider(row, capability)
              }}
            />
          )}

          {view.kind === 'chatgpt' && chatgptProvider && (
            <ChatGptView
              manifest={chatgptProvider.manifest}
              connected={chatgptProvider.connected}
              onUseKey={() => {
                cancelChatGptSignIn()
                setView({ kind: 'keys' })
              }}
              onDone={close}
              onDisconnect={disconnect}
            />
          )}

          {view.kind === 'openrouter' && (
            <div
              className="flex flex-col gap-3"
              data-testid="ai-connect-openrouter-view"
            >
              {(signIn.phase === 'idle' || signIn.phase === 'finishing') && (
                <div className="text-muted-foreground flex items-center gap-2 text-sm">
                  <Spinner className="size-4" />
                  {t('common.loading')}
                </div>
              )}

              {signIn.phase === 'waiting' && (
                <>
                  <div className="flex items-start gap-2.5 rounded-lg border p-3">
                    <Spinner className="mt-0.5 size-4 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {t('aiConnect.openrouter.waitingTitle')}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {signIn.blocked
                          ? t('aiConnect.openrouter.blocked')
                          : t('aiConnect.openrouter.waitingBody')}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant={signIn.blocked ? 'default' : 'outline'}
                    nativeButton={false}
                    render={
                      // A real link, so it works where a scripted window is
                      // blocked. The callback tab does the rest.
                      <a href={signIn.url} target="_blank" rel="noreferrer" />
                    }
                  >
                    <ExternalLink className="size-3.5" />
                    {t('aiConnect.openrouter.reopen')}
                  </Button>
                </>
              )}

              {signIn.phase === 'paste' && (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void openRouter.submitCode(code)
                  }}
                >
                  <p className="text-muted-foreground text-sm">
                    {t('aiConnect.openrouter.pasteBody')}
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="openrouter-code"
                      className="text-sm font-medium"
                    >
                      {t('aiConnect.openrouter.codeLabel')}
                    </label>
                    <Input
                      id="openrouter-code"
                      autoComplete="off"
                      spellCheck={false}
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 px-2"
                      onClick={() => void openExternalUrl(signIn.url)}
                    >
                      <ExternalLink className="size-3.5" />
                      {t('aiConnect.openrouter.reopen')}
                    </Button>
                    <Button type="submit" disabled={!code.trim()}>
                      {t('aiProviders.connect')}
                    </Button>
                  </div>
                </form>
              )}

              {signIn.phase === 'error' && (
                <>
                  <p className="text-destructive text-sm">
                    {signIn.reason === 'expired'
                      ? t('aiConnect.openrouter.expired')
                      : t('aiConnect.openrouter.failed')}
                  </p>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setView({ kind: 'keys' })}
                    >
                      {t('aiConnect.key.title')}
                    </Button>
                    <Button type="button" onClick={startOpenRouterSignIn}>
                      {t('copilot.retry')}
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}

          {view.kind === 'provider' && selected && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {Object.entries(selected.manifest.config).map(([key, field]) => (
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

              {error && (
                <p className="text-destructive text-xs" role="alert">
                  {error}
                </p>
              )}

              {vaultSealed ? (
                <div className="bg-well flex items-center gap-2 rounded-lg p-2.5 text-xs">
                  <LockKeyhole className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    {t('aiConnect.vaultLocked')}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => setUnlockOpen(true)}
                  >
                    {t('security.vault.sealedBannerAction')}
                  </Button>
                </div>
              ) : (
                <p className="text-muted-foreground text-[11px] leading-snug">
                  {storageNote}{' '}
                  {!isLocal && tier === 'device' && (
                    <button
                      type="button"
                      className="text-foreground underline underline-offset-2"
                      onClick={() => setEnrollOpen(true)}
                    >
                      {t('aiConnect.storage.protect')}
                    </button>
                  )}
                </p>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {keyUrl ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 px-2"
                      onClick={() => void openExternalUrl(keyUrl)}
                    >
                      <ExternalLink className="size-3.5" />
                      {isLocal
                        ? t('aiConnect.local.guide')
                        : t('aiProviders.getKey')}
                    </Button>
                  ) : null}
                  {selected.connected && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:text-destructive px-2"
                      disabled={busy}
                      onClick={() => void disconnect(selected.manifest)}
                    >
                      {t('accounts.disconnect')}
                    </Button>
                  )}
                </div>
                <Button type="submit" disabled={busy}>
                  {busy ? t('common.loading') : t('aiProviders.connect')}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <VaultUnlockDialog open={unlockOpen} onOpenChange={setUnlockOpen} />
      <VaultEnrollmentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
    </>
  )
}

function ProviderList({
  rows,
  onPick,
}: {
  rows: Array<AiProviderRow>
  onPick: (row: AiProviderRow) => void
}) {
  const { t } = useTranslation()
  const { pluginDescription } = useLocalized()
  const aiName = useAiName()

  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        {t('aiProviders.noneInstalled')}
      </p>
    )
  }

  return (
    <div className="flex max-h-[min(60svh,420px)] flex-col gap-1.5 overflow-y-auto">
      {rows.map((row) => (
        <ChoiceRow
          key={row.manifest.id}
          testId={`ai-provider-${row.manifest.id}`}
          mark={<ProviderMark manifest={row.manifest} />}
          title={
            <>
              {aiName(row.manifest)}
              {row.connected && (
                <Badge variant="secondary" className="gap-1 py-0">
                  <Check className="size-3" />
                  {t('aiProviders.connected')}
                </Badge>
              )}
              {!row.connected &&
                AI_PROVIDER_INFO[row.manifest.id]?.freeTier && (
                  <Badge variant="outline" className="py-0">
                    {t('aiConnect.freeTier')}
                  </Badge>
                )}
            </>
          }
          description={pluginDescription(row.manifest)}
          onClick={() => onPick(row)}
        />
      ))}
    </div>
  )
}

/**
 * The dialog's one mount, in `_terminal.tsx` above the desktop/mobile branch.
 * It also finishes an OpenRouter sign-in that comes back while the dialog is
 * closed, or after the terminal was reloaded mid-flow.
 */
export function AiSetupDialogHost() {
  const isOpen = useAiSetupStore((s) => s.isOpen)
  const setOpen = useAiSetupStore((s) => s.setOpen)
  useOpenRouterCompletion(useCallback(() => setOpen(false), [setOpen]))
  return <AiConnectDialog open={isOpen} onOpenChange={setOpen} />
}
