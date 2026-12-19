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
import { Spinner } from '@pairlens/ui/components/ui/spinner'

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

import type { ChatGptSignInReason } from '@/lib/ai/chatgpt-oauth'
import { PluginBrandTile } from '@/components/plugins/plugin-icon'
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
}: {
  manifest: PluginManifest
  connected: boolean
  onUseKey: () => void
  onDone: () => void
  onDisconnect: (manifest: PluginManifest) => Promise<void>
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
        className="flex flex-col gap-3"
        data-testid="ai-connect-chatgpt-view"
      >
        <div className="flex items-start gap-2.5 rounded-lg border p-3">
          <Spinner className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {signIn.phase === 'waiting'
                ? t('aiConnect.chatgpt.waitingTitle')
                : t('aiConnect.chatgpt.finishing')}
            </p>
            {signIn.phase === 'waiting' ? (
              <p className="text-muted-foreground mt-0.5 text-xs">
                {t('aiConnect.chatgpt.waitingBody')}
              </p>
            ) : null}
          </div>
        </div>
        {url ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => void openExternalUrl(url)}
          >
            <ExternalLink className="size-3.5" />
            {t('aiConnect.chatgpt.reopen')}
          </Button>
        ) : null}
      </div>
    )
  }

  if (signIn.phase === 'error') {
    const { reason } = signIn
    const otherAccount = reason === 'different-account'
    return (
      <div
        className="flex flex-col gap-3"
        data-testid="ai-connect-chatgpt-view"
      >
        <p className="text-destructive text-sm" role="alert">
          {reasonText(reason, t)}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onUseKey}>
            {t('aiConnect.key.title')}
          </Button>
          {otherAccount || reason === 'ineligible' ? (
            <Button
              type="button"
              variant={otherAccount ? 'outline' : 'default'}
              onClick={() => void start({ differentAccount: true })}
            >
              {t('aiConnect.chatgpt.otherAccount')}
            </Button>
          ) : null}
          {reason === 'ineligible' ? null : (
            <Button
              type="button"
              onClick={() => void start({ reconsent: reason === 'plan-off' })}
            >
              {reason === 'plan-off'
                ? t('aiConnect.chatgpt.turnOnPlan')
                : t('copilot.retry')}
            </Button>
          )}
        </div>
      </div>
    )
  }

  if (!connected || !account) {
    return (
      <div
        className="flex flex-col gap-3"
        data-testid="ai-connect-chatgpt-view"
      >
        <p className="text-muted-foreground text-sm">
          {connected
            ? t('aiConnect.chatgpt.signedOut')
            : t('aiConnect.chatgpt.intro')}
        </p>
        <ContinueWithChatGpt onClick={() => void start()} />
        {readRegistration() ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void start({ differentAccount: true })}
          >
            {t('aiConnect.chatgpt.otherAccount')}
          </Button>
        ) : null}
        <p className="text-muted-foreground text-[11px] leading-snug">
          {t('aiConnect.chatgpt.storage')}
        </p>
      </div>
    )
  }

  if (notice) {
    return (
      <div
        className="flex flex-col gap-3"
        data-testid="ai-connect-chatgpt-notice"
      >
        <div className="rounded-lg border p-3">
          <p className="text-sm font-medium">
            {t('aiConnect.chatgpt.noticeTitle')}
          </p>
          <p className="text-muted-foreground mt-1 text-sm">
            {t('aiConnect.chatgpt.noticeBody')}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={openChatGptUsage}>
            {t('aiConnect.chatgpt.manageUsage')}
          </Button>
          <Button
            type="button"
            onClick={() => {
              markPlanNoticeSeen()
              setNotice(false)
              cancelChatGptSignIn()
              onDone()
            }}
          >
            {t('aiConnect.chatgpt.noticeDone')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="ai-connect-chatgpt-view">
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">
            {account.email
              ? t('aiConnect.chatgpt.account', { email: account.email })
              : t('aiConnect.chatgpt.accountUnknown')}
          </p>
          <p className="text-muted-foreground text-xs">
            {t('aiConnect.chatgpt.usingPlan')}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={openChatGptUsage}
        >
          {t('aiConnect.chatgpt.manageUsage')}
        </Button>
      </div>

      <ModelField manifest={manifest} subject={account.subject} />

      <p className="text-muted-foreground text-[11px] leading-snug">
        {t('aiConnect.chatgpt.storage')}
      </p>

      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-destructive px-2"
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
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={signingOut}
          onClick={() => void start({ differentAccount: true })}
        >
          {t('aiConnect.chatgpt.otherAccount')}
        </Button>
      </div>
    </div>
  )
}

/** OpenAI's button: its wording, its mark, black or white and nothing else. */
function ContinueWithChatGpt({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <Button
      type="button"
      className="gap-2 bg-black text-white hover:bg-black/85 dark:bg-white dark:text-black dark:hover:bg-white/85"
      data-oai-siwc-button
      onClick={onClick}
    >
      <PluginBrandTile
        id="chatgpt-inference"
        name="ChatGPT"
        src="/posters/openai-inference.png"
        size={18}
        iconSize={14}
        className="rounded-[4px]"
      />
      {t('aiConnect.chatgpt.title')}
    </Button>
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
    <div className="space-y-1.5">
      <label htmlFor="chatgpt-model" className="text-sm font-medium">
        {t('aiConnect.chatgpt.model')}
      </label>
      <Select
        value={model}
        onValueChange={(value) => {
          if (value && value !== model) void setModel(value)
        }}
      >
        <SelectTrigger id="chatgpt-model" className="w-full">
          <SelectValue>
            {shown.find((option) => option.slug === model)?.name}
          </SelectValue>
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
        <p className="text-muted-foreground text-xs">
          {t('aiConnect.chatgpt.modelsFailed')}
        </p>
      ) : null}
    </div>
  )
}
