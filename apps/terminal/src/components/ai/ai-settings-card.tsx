// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/**
 * "Your AI" in Settings → Assistant: the permanent way back into the connect
 * dialog.
 *
 * The connect card in the conversation is a one-way door. It disappears the
 * moment a provider works, so without this card there is nowhere to fix a
 * mistyped key, add web search later, or see which account answers. It sits
 * at the top of the assistant settings because the provider is the first
 * thing the assistant needs, and it shows signed in or out: the provider has
 * nothing to do with the Pairlens account.
 *
 * It is also where a browser that holds AI keys without a vault says so in
 * plain words, with the one tap that fixes it.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plug, ShieldAlert } from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'

import { openChatGptUsage, useChatGptAccount } from './use-chatgpt'
import { useAiProviders } from './use-ai-connect'
import { useAiChoice } from './use-ai-choice'
import { useAiName } from './use-ai-name'
import { PluginBrandTile } from '@/components/plugins/plugin-icon'
import { VaultEnrollmentDialog } from '@/components/security/vault-enrollment-dialog'
import { track } from '@/lib/analytics-events'
import { CHATGPT_PLUGIN_ID } from '@/lib/ai/provider-catalog'
import {
  unprotectedSecretCount,
  usePluginSecretTier,
  usePluginSecretsVersion,
} from '@/lib/plugins/plugin-secrets'
import { useAiSetupStore } from '@/stores/ai-setup-store'

export function AiSettingsCard() {
  const { t } = useTranslation()
  const aiName = useAiName()
  const open = useAiSetupStore((s) => s.open)
  // Who a new conversation starts with.
  const choice = useAiChoice(null)
  const active = choice?.provider.manifest ?? null
  const model = choice?.model.name
  const account = useChatGptAccount()
  const onPlan = active?.id === CHATGPT_PLUGIN_ID
  const search = useAiProviders('ai:web-search').find((p) => p.connected)
  const tier = usePluginSecretTier()
  // Re-read the count whenever a secret is written, moved or deleted.
  usePluginSecretsVersion()
  const unprotected = tier === 'device' && unprotectedSecretCount() > 0
  const [enrollOpen, setEnrollOpen] = useState(false)

  return (
    <section
      className="max-w-4xl rounded-xl border p-5"
      data-testid="ai-settings-card"
    >
      <h3 className="font-medium">{t('aiConnect.settings.title')}</h3>
      <p className="text-muted-foreground mt-1 text-sm">
        {t('aiConnect.settings.description')}
      </p>

      {active ? (
        <div className="mt-4 flex items-center gap-3">
          <PluginBrandTile
            id={active.id}
            name={active.name}
            src={active.icon}
            size={32}
            iconSize={20}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{aiName(active)}</div>
            <div className="text-muted-foreground truncate text-xs">
              {model || t('aiConnect.answering')}
            </div>
            {onPlan ? (
              <div className="text-muted-foreground truncate text-xs">
                {account?.email
                  ? t('aiConnect.chatgpt.account', { email: account.email })
                  : t('aiConnect.chatgpt.usingPlan')}
              </div>
            ) : null}
          </div>
          {onPlan ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={openChatGptUsage}
            >
              {t('aiConnect.chatgpt.manageUsage')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {search ? (
        <p className="text-muted-foreground mt-3 text-sm">
          {t('aiConnect.searchConnected', {
            provider: aiName(search.manifest),
          })}
        </p>
      ) : null}

      {unprotected ? (
        <div className="bg-well mt-4 flex items-start gap-2 rounded-lg p-3 text-sm">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            {t('aiConnect.settings.unprotected')}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setEnrollOpen(true)}
          >
            {t('aiConnect.storage.protect')}
          </Button>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant={active ? 'outline' : 'default'}
          onClick={() => {
            if (!active) {
              track('ai_connect_prompt_shown', {
                surface: 'settings',
                trigger: 'manual',
              })
            }
            open({ target: 'home', surface: 'settings' })
          }}
        >
          <Plug className="size-3.5" />
          {active ? t('aiProviders.manage') : t('aiConnect.title')}
        </Button>
        {active && !search ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => open({ target: 'search', surface: 'settings' })}
          >
            {t('aiConnect.searchAdd')}
          </Button>
        ) : null}
      </div>

      <VaultEnrollmentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
    </section>
  )
}
