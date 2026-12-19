// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the assistant shows under a question it cannot answer yet.
 *
 * With no AI connected the composer still works: the question is kept in the
 * thread as a waiting turn, and this card sits under it. Connect anything and
 * the question is sent by itself. Asking first and connecting second is the
 * point: a person who has already typed what they want has a reason to finish
 * the setup, and never has to type it again.
 *
 * No account and no price anywhere on it. The buttons are the things a person
 * might already have; each opens the dialog one step in.
 *
 * The other state is a key that IS saved but sits in a sealed vault. That is
 * not "no AI", so the card says so and offers the unlock instead.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Cpu, KeyRound, LockKeyhole } from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'

import { useStartChatGptSignIn } from './use-chatgpt'
import { startOpenRouterSignIn, useAiProviders } from './use-ai-connect'
import type { AiConnectSurface } from '@/lib/analytics-events'
import { PluginBrandTile } from '@/components/plugins/plugin-icon'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { track } from '@/lib/analytics-events'
import {
  CHATGPT_PLUGIN_ID,
  LOCAL_PLUGIN_ID,
  OPENROUTER_PLUGIN_ID,
} from '@/lib/ai/provider-catalog'
import {
  pluginSecretsLocked,
  usePluginSecretsVersion,
} from '@/lib/plugins/plugin-secrets'
import { useAiSetupStore } from '@/stores/ai-setup-store'

export function AiConnectCard({
  surface,
  hasQuestion,
}: {
  surface: AiConnectSurface
  /** A question is waiting above the card, so the copy can promise to send it. */
  hasQuestion: boolean
}) {
  const { t } = useTranslation()
  const open = useAiSetupStore((s) => s.open)
  const models = useAiProviders('ai:inference')
  const [unlockOpen, setUnlockOpen] = useState(false)
  const startChatGpt = useStartChatGptSignIn()
  // Re-read when the secret store settles: a sealed vault is the one case
  // where a key exists and nothing is connected.
  usePluginSecretsVersion()
  const locked = pluginSecretsLocked()

  const has = (id: string) => models.some((p) => p.manifest.id === id)

  if (locked) {
    return (
      <div
        className="ai-tile flex flex-col gap-2.5 rounded-[10px] p-3"
        data-testid="ai-connect-card"
      >
        <div className="flex items-start gap-2">
          <LockKeyhole className="mt-0.5 size-3.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-[13px] font-medium">
              {t('aiConnect.card.lockedTitle')}
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
              {t('aiConnect.card.lockedBody')}
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => setUnlockOpen(true)}>
          {t('security.vault.sealedBannerAction')}
        </Button>
        <VaultUnlockDialog open={unlockOpen} onOpenChange={setUnlockOpen} />
      </div>
    )
  }

  const pick = (
    option: 'chatgpt' | 'openrouter' | 'key' | 'local',
    pluginId?: string,
  ) => {
    track('ai_connect_option_selected', {
      option,
      surface,
      ...(pluginId ? { plugin_id: pluginId } : {}),
    })
  }

  return (
    <div
      className="ai-tile flex flex-col gap-2.5 rounded-[10px] p-3 text-left"
      data-testid="ai-connect-card"
    >
      <div>
        <p className="text-[13px] font-medium">
          {hasQuestion ? t('aiConnect.card.title') : t('aiConnect.title')}
        </p>
        <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
          {hasQuestion ? t('aiConnect.card.body') : t('aiConnect.description')}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        {has(CHATGPT_PLUGIN_ID) && (
          <Button
            size="sm"
            className="justify-start gap-2 bg-black text-white hover:bg-black/85 dark:bg-white dark:text-black dark:hover:bg-white/85"
            data-testid="ai-card-chatgpt"
            data-oai-siwc-button
            onClick={() => {
              pick('chatgpt', CHATGPT_PLUGIN_ID)
              void startChatGpt()
              open({ target: 'chatgpt', surface })
            }}
          >
            <PluginBrandTile
              id={CHATGPT_PLUGIN_ID}
              name="ChatGPT"
              src="/posters/openai-inference.png"
              size={18}
              iconSize={14}
              className="rounded-[4px]"
            />
            {t('aiConnect.chatgpt.title')}
          </Button>
        )}
        {has(OPENROUTER_PLUGIN_ID) && (
          <Button
            size="sm"
            variant={has(CHATGPT_PLUGIN_ID) ? 'outline' : 'default'}
            className="justify-start gap-2"
            data-testid="ai-card-openrouter"
            onClick={() => {
              pick('openrouter', OPENROUTER_PLUGIN_ID)
              // Inside the click: this is what opens the consent tab.
              startOpenRouterSignIn()
              open({ target: 'openrouter', surface })
            }}
          >
            <PluginBrandTile
              id={OPENROUTER_PLUGIN_ID}
              name="OpenRouter"
              src="/posters/openrouter-inference.png"
              size={18}
              iconSize={12}
              className="rounded-[4px]"
            />
            {t('aiConnect.openrouter.title')}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          className="justify-start gap-2"
          data-testid="ai-card-keys"
          onClick={() => {
            pick('key')
            open({ target: 'keys', surface })
          }}
        >
          <KeyRound className="size-3.5" />
          {t('aiConnect.key.title')}
        </Button>
        {has(LOCAL_PLUGIN_ID) && (
          <Button
            size="sm"
            variant="outline"
            className="justify-start gap-2"
            data-testid="ai-card-local"
            onClick={() => {
              pick('local', LOCAL_PLUGIN_ID)
              open({ target: 'local', surface })
            }}
          >
            <Cpu className="size-3.5" />
            {t('aiConnect.local.title')}
          </Button>
        )}
      </div>

      <p className="text-muted-foreground text-[11px] leading-snug">
        {t('aiConnect.card.privacy')}
      </p>
    </div>
  )
}
