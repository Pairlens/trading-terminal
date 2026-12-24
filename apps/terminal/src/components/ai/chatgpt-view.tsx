// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The ChatGPT screen of the connect dialog: signing in, and what there is to
 * see and change once signed in.
 *
 * Three things on it are OpenAI's terms for using someone's plan, not
 * decoration: the one-time notice that the plan is what answers, the line that
 * says so afterwards, and "Manage usage" beside it.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink } from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'

import { Aside, Go, Problem } from './connect-parts'
import { CourierWaiting } from './courier-track'
import { useConfiguredModel } from './use-ai-connect'
import {
  markPlanNoticeSeen,
  openChatGptUsage,
  planNoticeSeen,
  useChatGptAccount,
  useChatGptModels,
  useEndChatGptSession,
  useSetChatGptModel,
  useStartChatGptSignIn,
} from './use-chatgpt'
import type { PluginManifest } from '@pairlens/plugin-system'
import type { Ref } from 'react'
import type { WaitingHandle } from './courier-track'

import type { ChatGptSignInReason } from '@/lib/ai/chatgpt-oauth'
import { pluginIconSrc } from '@/components/plugins/plugin-brand'
import { PluginMark } from '@/components/plugins/plugin-mark'
import {
  cancelChatGptSignIn,
  useChatGptSignInState,
} from '@/lib/ai/chatgpt-sign-in'
import { readRegistration } from '@/lib/ai/chatgpt-session'
import { openExternalUrl } from '@/lib/platform'

/** One sentence per reason, as whole literals so the i18n audit sees them. */
function reasonText(
  reason: ChatGptSignInReason,
  t: (key: string) => string,
): string {
  switch (reason) {
    case 'declined':
      return t('aiConnect.chatgpt.error.declined')
    case 'plan-off':
      return t('aiConnect.chatgpt.error.planOff')
    case 'ineligible':
      return t('aiConnect.chatgpt.error.ineligible')
    case 'different-account':
      return t('aiConnect.chatgpt.error.differentAccount')
    case 'timeout':
      return t('aiConnect.chatgpt.error.timeout')
    case 'network':
      return t('aiConnect.chatgpt.error.network')
    case 'signed-out':
      return t('aiConnect.chatgpt.signedOut')
    case 'failed':
      return t('aiConnect.chatgpt.error.failed')
  }
}

export function ChatGptView({
  manifest,
  connected,
  onUseKey,
  onDone,
  onDisconnect,
  waitingRef,
}: {
  manifest: PluginManifest
  connected: boolean
  onUseKey: () => void
  onDone: () => void
  onDisconnect: (manifest: PluginManifest) => Promise<void>
  /** The strip it waits on, for whoever hears that the sign-in finished. */
  waitingRef?: Ref<WaitingHandle>
}) {
  const { t } = useTranslation()
  const signIn = useChatGptSignInState()
  const start = useStartChatGptSignIn()
  const account = useChatGptAccount()
  const endSession = useEndChatGptSession()
  const [notice, setNotice] = useState(() => !planNoticeSeen())
  const [signingOut, setSigningOut] = useState(false)

  if (signIn.phase === 'waiting' || signIn.phase === 'finishing') {
    const url = signIn.phase === 'waiting' ? signIn.url : null
    return (
      <div
        className="flex flex-col gap-4"
        data-testid="ai-connect-chatgpt-view"
      >
        <CourierWaiting
          logo={pluginIconSrc(manifest.id, manifest.icon)}
          ref={waitingRef}
        />
        <div>
          <p className="text-[15px] font-semibold">
            {signIn.phase === 'waiting'
              ? t('aiConnect.chatgpt.waitingTitle')
              : t('aiConnect.chatgpt.finishing')}
          </p>
          {signIn.phase === 'waiting' ? (
            <p className="mt-1 text-sm leading-[1.4] font-medium">
              {t('aiConnect.chatgpt.waitingBody')}
            </p>
          ) : null}
        </div>
        {url ? (
          <Aside
            className="self-start"
            onClick={() => void openExternalUrl(url)}
          >
            <ExternalLink />
            {t('aiConnect.chatgpt.reopen')}
          </Aside>
        ) : null}
      </div>
    )
  }

  if (signIn.phase === 'error') {
    const { reason } = signIn
    const otherAccount = reason === 'different-account'
    const other = () => void start({ differentAccount: true })
    return (
      <div
        className="flex flex-col gap-4"
        data-testid="ai-connect-chatgpt-view"
      >
        <Problem>{reasonText(reason, t)}</Problem>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {reason === 'ineligible' ? (
            <Go onClick={other}>{t('aiConnect.chatgpt.otherAccount')}</Go>
          ) : (
            <Go
              onClick={() => void start({ reconsent: reason === 'plan-off' })}
            >
              {reason === 'plan-off'
                ? t('aiConnect.chatgpt.turnOnPlan')
                : t('copilot.retry')}
            </Go>
          )}
          {otherAccount ? (
            <Aside onClick={other}>{t('aiConnect.chatgpt.otherAccount')}</Aside>
          ) : null}
          <Aside onClick={onUseKey}>{t('aiConnect.key.title')}</Aside>
        </div>
      </div>
    )
  }

  if (!connected || !account) {
    return (
      <div
        className="flex flex-col gap-4"
        data-testid="ai-connect-chatgpt-view"
      >
        <p className="text-sm leading-[1.4] font-medium">
          {connected
            ? t('aiConnect.chatgpt.signedOut')
            : t('aiConnect.chatgpt.intro')}
        </p>
        <ContinueWithChatGpt onClick={() => void start()} />
        {readRegistration() ? (
          <Aside
            className="self-start"
            onClick={() => void start({ differentAccount: true })}
          >
            {t('aiConnect.chatgpt.otherAccount')}
          </Aside>
        ) : null}
        <p className="text-[12.5px] leading-[1.35] font-medium">
          {t('aiConnect.chatgpt.storage')}
        </p>
      </div>
    )
  }

  if (notice) {
    return (
      <div
        className="flex flex-col gap-4"
        data-testid="ai-connect-chatgpt-notice"
      >
        <div>
          <p className="text-[15px] font-semibold">
            {t('aiConnect.chatgpt.noticeTitle')}
          </p>
          <p className="mt-1 text-sm leading-[1.4] font-medium">
            {t('aiConnect.chatgpt.noticeBody')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Go
            onClick={() => {
              markPlanNoticeSeen()
              setNotice(false)
              cancelChatGptSignIn()
              onDone()
            }}
          >
            {t('aiConnect.chatgpt.noticeDone')}
          </Go>
          <Aside onClick={openChatGptUsage}>
            {t('aiConnect.chatgpt.manageUsage')}
          </Aside>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="ai-connect-chatgpt-view">
      <div className="flex items-center gap-3">
        <PluginMark id={manifest.id} icon={manifest.icon} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">
            {account.email
              ? t('aiConnect.chatgpt.account', { email: account.email })
              : t('aiConnect.chatgpt.accountUnknown')}
          </p>
          <p className="mt-0.5 text-[13px] font-medium">
            {t('aiConnect.chatgpt.usingPlan')}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={openChatGptUsage}>
          {t('aiConnect.chatgpt.manageUsage')}
        </Button>
      </div>

      <ModelField manifest={manifest} subject={account.subject} />

      <p className="text-[12.5px] leading-[1.35] font-medium">
        {t('aiConnect.chatgpt.storage')}
      </p>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <Aside
          disabled={signingOut}
          onClick={() => void start({ differentAccount: true })}
        >
          {t('aiConnect.chatgpt.otherAccount')}
        </Aside>
        <Aside
          disabled={signingOut}
          onClick={async () => {
            setSigningOut(true)
            try {
              await endSession()
              await onDisconnect(manifest)
            } finally {
              setSigningOut(false)
            }
          }}
        >
          {signingOut ? t('common.loading') : t('aiConnect.chatgpt.signOut')}
        </Aside>
      </div>
    </div>
  )
}

/** OpenAI's button: its wording, its mark, black or white and nothing else. */
function ContinueWithChatGpt({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <Go
      className="gap-2.5 self-start bg-white text-black hover:bg-white/85 dark:bg-black dark:text-white dark:hover:bg-black/85"
      data-oai-siwc-button
      onClick={onClick}
    >
      <PluginMark id="chatgpt-inference" size={24} />
      {t('aiConnect.chatgpt.title')}
    </Go>
  )
}

function ModelField({
  manifest,
  subject,
}: {
  manifest: PluginManifest
  subject: string
}) {
  const { t } = useTranslation()
  const model = useConfiguredModel(manifest)
  const setModel = useSetChatGptModel()
  const models = useChatGptModels(subject)
  const options = models.data ?? []
  // The one in use stays selectable even if the list did not load.
  const shown = options.some((option) => option.slug === model)
    ? options
    : [...(model ? [{ slug: model, name: model }] : []), ...options]

  return (
    <div>
      <label
        htmlFor="chatgpt-model"
        className="mb-1.5 block text-[13.5px] font-semibold"
      >
        {t('aiConnect.chatgpt.model')}
      </label>
      <Select
        items={shown.map((option) => ({
          value: option.slug,
          label: option.name,
        }))}
        value={model}
        onValueChange={(value) => {
          if (value && value !== model) void setModel(value)
        }}
      >
        <SelectTrigger
          id="chatgpt-model"
          className="h-11 w-full rounded-xl px-3.5 text-[15px]"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {shown.map((option) => (
            <SelectItem key={option.slug} value={option.slug}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {models.isError ? (
        <p className="mt-1.5 text-[12.5px] font-medium">
          {t('aiConnect.chatgpt.modelsFailed')}
        </p>
      ) : null}
    </div>
  )
}
