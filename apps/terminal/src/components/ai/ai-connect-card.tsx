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
import { KeyRound, Lock, Monitor } from 'lucide-react'

import { useStartChatGptSignIn } from './use-chatgpt'
import { startOpenRouterSignIn, useAiProviders } from './use-ai-connect'
import type { ReactNode } from 'react'
import type { AiConnectSurface } from '@/lib/analytics-events'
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
      <div className="ai-doors" data-testid="ai-connect-card">
        <h3>{t('aiConnect.card.lockedTitle')}</h3>
        <p>{t('aiConnect.card.lockedBody')}</p>
        <div className="mt-4">
          <Door
            icon={<Lock />}
            title={t('security.vault.sealedBannerAction')}
            onClick={() => setUnlockOpen(true)}
          />
        </div>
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
    <div className="ai-doors" data-testid="ai-connect-card">
      <h3>{hasQuestion ? t('aiConnect.card.title') : t('aiConnect.title')}</h3>
      <p>
        {hasQuestion ? t('aiConnect.card.body') : t('aiConnect.description')}
      </p>

      <div className="mt-4 grid gap-[5px]">
        {has(CHATGPT_PLUGIN_ID) && (
          <Door
            testId="ai-card-chatgpt"
            siwc
            logo="/posters/openai-inference.png"
            title={t('aiConnect.chatgpt.title')}
            detail={t('aiConnect.chatgpt.description')}
            onClick={() => {
              pick('chatgpt', CHATGPT_PLUGIN_ID)
              void startChatGpt()
              open({ target: 'chatgpt', surface })
            }}
          />
        )}
        {has(OPENROUTER_PLUGIN_ID) && (
          <Door
            testId="ai-card-openrouter"
            logo="/posters/openrouter-inference.png"
            title={t('aiConnect.openrouter.title')}
            detail={t('aiConnect.openrouter.description')}
            onClick={() => {
              pick('openrouter', OPENROUTER_PLUGIN_ID)
              // Inside the click: this is what opens the consent tab.
              startOpenRouterSignIn()
              open({ target: 'openrouter', surface })
            }}
          />
        )}
        <Door
          testId="ai-card-keys"
          icon={<KeyRound />}
          title={t('aiConnect.key.title')}
          detail={t('aiConnect.key.description')}
          onClick={() => {
            pick('key')
            open({ target: 'keys', surface })
          }}
        />
        {has(LOCAL_PLUGIN_ID) && (
          <Door
            testId="ai-card-local"
            icon={<Monitor />}
            title={t('aiConnect.local.title')}
            detail={t('aiConnect.local.description')}
            onClick={() => {
              pick('local', LOCAL_PLUGIN_ID)
              open({ target: 'local', surface })
            }}
          />
        )}
      </div>

      <p className="flex items-center gap-2 text-[13px]!">
        <Lock className="size-4 shrink-0" strokeWidth={2.25} />
        {t('aiConnect.card.privacy')}
      </p>
    </div>
  )
}

/** One way to connect an AI: a thing you may already have. */
function Door({
  logo,
  icon,
  title,
  detail,
  onClick,
  testId,
  siwc,
}: {
  logo?: string
  icon?: ReactNode
  title: string
  detail?: string
  onClick: () => void
  testId?: string
  /** OpenAI asks for its own sign-in button to be marked. */
  siwc?: boolean
}) {
  return (
    <button
      type="button"
      className="ai-door"
      data-testid={testId}
      data-oai-siwc-button={siwc ? '' : undefined}
      onClick={onClick}
    >
      <span className="ai-door-tile" aria-hidden>
        {logo ? <img src={logo} alt="" /> : icon}
      </span>
      <span className="min-w-0">
        <b>{title}</b>
        {detail ? <small>{detail}</small> : null}
      </span>
    </button>
  )
}
