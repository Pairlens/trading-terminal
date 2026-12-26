// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/**
 * "Your AI" in Settings → Assistant: every AI that can answer, and which one
 * does.
 *
 * The connect card in the conversation is a one-way door. It disappears the
 * moment a provider works, so without this page there is nowhere to fix a
 * mistyped key, add web search later, or see which account answers. It comes
 * first in the assistant settings because the provider is the first thing the
 * assistant needs, and it shows signed in or out: the provider has nothing to
 * do with the Pairlens account.
 *
 * Pressing one that is connected makes it answer from now on. Pressing one
 * that is not opens the one dialog that connects an AI, on that AI. A radio
 * group would promise that a press always picks, so these are buttons.
 *
 * It is also where a browser that holds AI keys without a vault says so in
 * plain words, with the one tap that fixes it.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Globe, Plug, ShieldAlert } from 'lucide-react'

import { cn } from '@pairlens/ui'

import { openChatGptUsage, useChatGptAccount } from './use-chatgpt'
import { useAiProviders } from './use-ai-connect'
import { useAiChoice } from './use-ai-choice'
import { useAiName } from './use-ai-name'
import type { AiSetupTarget } from '@/stores/ai-setup-store'
import { SettingsButton } from '@/components/settings/settings-kit'
import { PluginMark } from '@/components/plugins/plugin-mark'
import { VaultEnrollmentDialog } from '@/components/security/vault-enrollment-dialog'
import { track } from '@/lib/analytics-events'
import { answerWith } from '@/lib/ai/ai-choice'
import { CHATGPT_PLUGIN_ID, LOCAL_PLUGIN_ID } from '@/lib/ai/provider-catalog'
import { usePairlens } from '@/lib/pairlens-provider'
import {
  unprotectedSecretCount,
  usePluginSecretTier,
  usePluginSecretsVersion,
} from '@/lib/plugins/plugin-secrets'
import { useAiSetupStore } from '@/stores/ai-setup-store'

function targetOf(id: string): AiSetupTarget {
  if (id === CHATGPT_PLUGIN_ID) return 'chatgpt'
  if (id === LOCAL_PLUGIN_ID) return 'local'
  return `provider:${id}`
}

export function AiSettingsCard() {
  const { t } = useTranslation()
  const { pluginManager } = usePairlens()
  const aiName = useAiName()
  const open = useAiSetupStore((s) => s.open)
  const providers = useAiProviders('ai:inference')
  // Who a new conversation starts with.
  const choice = useAiChoice(null)
  const active = choice?.provider.manifest ?? null
  const model = choice?.model.name
  const account = useChatGptAccount()
  const onPlan = active?.id === CHATGPT_PLUGIN_ID
  const connectedSearch = useAiProviders('ai:web-search').find(
    (p) => p.connected,
  )?.manifest
  // With no search connected, an AI that can looks things up itself.
  const search = connectedSearch ?? (choice?.provider.searchWeb ? active : null)
  const tier = usePluginSecretTier()
  // Re-read the count whenever a secret is written, moved or deleted.
  usePluginSecretsVersion()
  const unprotected = tier === 'device' && unprotectedSecretCount() > 0
  const [enrollOpen, setEnrollOpen] = useState(false)

  const setUp = (target: AiSetupTarget) => {
    if (!active) {
      track('ai_connect_prompt_shown', {
        surface: 'settings',
        trigger: 'manual',
      })
    }
    open({ target, surface: 'settings' })
  }

  return (
    <div data-testid="ai-settings-card">
      <ul className="mt-4 grid grid-cols-2 gap-2 @[640px]/set:grid-cols-3 @[800px]/set:grid-cols-4">
        {providers.map(({ manifest, connected }) => {
          const answers = active?.id === manifest.id
          return (
            <li key={manifest.id}>
              <button
                type="button"
                aria-pressed={answers}
                onClick={() => {
                  if (!connected) setUp(targetOf(manifest.id))
                  else if (!answers)
                    answerWith(manifest.id, pluginManager, null)
                }}
                className={cn(
                  'flex h-[62px] w-full cursor-pointer items-center gap-[11px] rounded-[13px] bg-card pr-3 pl-[11px] text-left transition-[background-color,color,translate] duration-150 outline-hidden hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover active:translate-y-0.5 motion-reduce:transition-none',
                  answers && 'bg-primary text-primary-foreground',
                )}
              >
                <PluginMark id={manifest.id} icon={manifest.icon} size={38} />
                <span className="min-w-0">
                  <span className="block truncate font-display text-base leading-[1.1] font-semibold tracking-[-0.03em]">
                    {aiName(manifest)}
                  </span>
                  <span
                    className={cn(
                      'mt-0.5 block truncate text-[12.5px] leading-[1.25]',
                      !answers && 'text-muted-foreground',
                    )}
                  >
                    {answers
                      ? model
                        ? t('aiConnect.settings.answersWith', { model })
                        : t('aiConnect.answering')
                      : connected
                        ? t('aiProviders.connected')
                        : t('aiProviders.connect')}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <SettingsButton type="button" onClick={() => setUp('home')}>
          <Plug className="size-4" />
          {active ? t('aiProviders.manage') : t('aiConnect.title')}
        </SettingsButton>
        {search ? (
          <SettingsButton
            type="button"
            onClick={() => open({ target: 'search', surface: 'settings' })}
          >
            <Globe className="size-4" />
            {t('aiConnect.searchConnected', {
              provider: aiName(search),
            })}
          </SettingsButton>
        ) : active ? (
          <SettingsButton
            type="button"
            onClick={() => open({ target: 'search', surface: 'settings' })}
          >
            <Globe className="size-4" />
            {t('aiConnect.searchAdd')}
          </SettingsButton>
        ) : null}
        {onPlan ? (
          <>
            <SettingsButton type="button" onClick={openChatGptUsage}>
              {t('aiConnect.chatgpt.manageUsage')}
              <ExternalLink className="size-3.5" />
            </SettingsButton>
            <span className="min-w-0 truncate pl-1 text-[13.5px] text-muted-foreground">
              {t('aiConnect.chatgpt.usingPlan')}
              {account?.email
                ? `, ${t('aiConnect.chatgpt.account', { email: account.email })}`
                : null}
            </span>
          </>
        ) : null}
      </div>

      {unprotected ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-solid py-3.5 pr-3.5 pl-4 text-solid-foreground">
          <ShieldAlert aria-hidden className="size-5 shrink-0" />
          <span className="min-w-48 flex-1 text-sm leading-[1.4] font-medium">
            {t('aiConnect.settings.unprotected')}
          </span>
          <SettingsButton
            type="button"
            className="bg-solid-foreground text-solid hover:bg-solid-foreground/90"
            onClick={() => setEnrollOpen(true)}
          >
            {t('aiConnect.storage.protect')}
          </SettingsButton>
        </div>
      ) : null}

      <VaultEnrollmentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
    </div>
  )
}
