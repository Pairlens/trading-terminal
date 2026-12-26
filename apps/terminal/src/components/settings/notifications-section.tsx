// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import * as React from 'react'
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  Send,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  SettingsBlock,
  SettingsButton,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
} from './settings-kit'
import type { TFunction } from 'i18next'
import type { TelegramChat } from '@/lib/notifications/telegram'
import { SecretInput } from '@/components/chrome/secret-input'
import { VaultEnrollmentDialog } from '@/components/security/vault-enrollment-dialog'
import { useSystemNotificationPermission } from '@/hooks/use-system-notification-permission'
import { useTelegramConnection } from '@/hooks/use-telegram-connection'
import { isStandalone } from '@/lib/platform'
import { sendOsNotification } from '@/lib/notifications/platform-notify'
import { isVaultEnrollmentRequired } from '@/lib/security/vault/vault-errors'
import {
  TelegramApiError,
  connectTelegramBot,
  disconnectTelegram,
  fetchRecentChats,
  formatTelegramMessage,
  looksLikeBotToken,
  readTelegramToken,
  sendTelegramText,
  setTelegramChat,
} from '@/lib/notifications/telegram'

/** How long "Waiting for you to press Start" keeps polling before giving up. */
const CHAT_POLL_TIMEOUT_MS = 120_000
const CHAT_POLL_INTERVAL_MS = 2_000

type Feedback = { type: 'success' | 'error'; message: string } | null

/**
 * Bot API failures, in words that name the fix.
 *
 * Telegram's own `description` is precise and useless to the person holding
 * the phone — "Unauthorized" is what a wrong token says, "Forbidden" is what a
 * bot nobody pressed Start on says, and neither tells you which. The handful
 * of codes that a setup flow can actually produce get real copy; anything else
 * keeps Telegram's text, which beats a generic failure.
 */
function describeError(
  error: unknown,
  t: TFunction,
  /** Catalog key under `settings.notifications.telegram` for a failure with
   *  no Telegram error behind it at all — a dead network, a sealed vault. */
  fallbackKey: 'connectFailed' | 'testFailed' | 'chatFailed',
): string {
  if (error instanceof TelegramApiError) {
    const key =
      error.code === 401 || error.code === 404
        ? 'errorUnauthorized'
        : error.code === 403
          ? 'errorForbidden'
          : error.code === 409
            ? 'errorConflict'
            : error.code === 429
              ? 'errorRateLimited'
              : error.description.toLowerCase().includes('chat not found')
                ? 'errorChatNotFound'
                : null
    if (key) return t(`settings.notifications.telegram.${key}`)
    return error.description
  }
  if (error instanceof Error) return error.message
  return t(`settings.notifications.telegram.${fallbackKey}`)
}

/**
 * Notification delivery settings.
 *
 * Telegram is the only thing here so far, and it is here rather than on the
 * notifications canvas for one reason: the bot token is a credential. It goes
 * to the keychain next to the exchange keys, so it belongs on the same kind of
 * surface as those — a place where connecting and revoking are both obvious —
 * rather than in a node's config panel where it would look like rule data and
 * get synced like rule data.
 */
export function NotificationsSection() {
  const { t } = useTranslation()
  const connection = useTelegramConnection()

  return (
    <SettingsPage>
      {/* System notifications first: it is the channel most alert flows already
          use, and the one that fails silently when nobody granted it. */}
      <SystemNotifications />

      <SettingsBlock
        title={t('settings.notifications.telegram.title')}
        description={t('settings.notifications.telegram.description')}
      >
        {connection ? <Connected /> : <ConnectForm />}
        {/* Telegram moves an alert off this machine; it does not keep the
            rule running. Someone who reads "reaches your phone" as "works
            while Pairlens is shut" finds out by missing the alert. */}
        <SettingsNote icon={Info}>
          {t('settings.notifications.telegram.runningNote')}
        </SettingsNote>
        <SettingsNote icon={Lock} className="mt-2">
          {t('settings.notifications.telegram.privacyNote')}
        </SettingsNote>
      </SettingsBlock>
    </SettingsPage>
  )
}

// ── System notifications ─────────────────────────────────────────────

/**
 * The permission that every OS Notification step depends on.
 *
 * It lives here because of when a browser will honour the ask: Safari only
 * grants from a user gesture, and Chrome treats a dismissed prompt as a lasting
 * no. Requesting it the first time an alert fires — which is what delivery
 * falls back to — is therefore the worst moment available. A button in Settings
 * is a gesture, in context, at a time the user chose.
 */
function SystemNotifications() {
  const { t } = useTranslation()
  const { permission, request, refresh } = useSystemNotificationPermission()
  const [feedback, setFeedback] = React.useState<Feedback>(null)
  const [busy, setBusy] = React.useState(false)

  const handleEnable = async () => {
    setBusy(true)
    setFeedback(null)
    try {
      const next = await request()
      if (next === 'denied') {
        setFeedback({
          type: 'error',
          message: t(
            isStandalone
              ? 'settings.notifications.system.blockedHelpDesktop'
              : 'settings.notifications.system.blockedHelpBrowser',
          ),
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleTest = async () => {
    setBusy(true)
    setFeedback(null)
    try {
      await sendOsNotification(
        t('settings.notifications.system.testTitle'),
        t('settings.notifications.system.testBody'),
      )
      setFeedback({
        type: 'success',
        message: t('settings.notifications.system.testSent'),
      })
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : t('settings.notifications.system.testFailed'),
      })
      // The permission may be what changed — repaint from the source of truth
      // rather than from what the card believed a moment ago.
      refresh()
    } finally {
      setBusy(false)
    }
  }

  const status =
    permission === 'granted'
      ? t('settings.notifications.system.statusGranted')
      : permission === 'denied'
        ? t('settings.notifications.system.statusBlocked')
        : permission === 'unsupported'
          ? t('settings.notifications.system.statusUnsupported')
          : t('settings.notifications.system.statusPrompt')

  return (
    <>
      <SettingsTitle
        title={t('settings.notifications.system.title')}
        description={t('settings.notifications.system.description')}
      />
      <SettingsRows>
        <SettingsRow
          title={
            <span className="flex items-center gap-2">
              {permission === 'granted' ? (
                <Check aria-hidden className="size-[18px] shrink-0" />
              ) : permission === null ? (
                <Loader2
                  aria-hidden
                  className="size-[18px] shrink-0 animate-spin"
                />
              ) : (
                <BellOff aria-hidden className="size-[18px] shrink-0" />
              )}
              {status}
            </span>
          }
          description={
            permission === 'denied'
              ? t(
                  isStandalone
                    ? 'settings.notifications.system.blockedHelpDesktop'
                    : 'settings.notifications.system.blockedHelpBrowser',
                )
              : permission === 'unsupported'
                ? t('settings.notifications.system.unsupportedHelp')
                : undefined
          }
        >
          {permission === 'prompt' ? (
            <SettingsButton
              variant="default"
              onClick={() => void handleEnable()}
              disabled={busy}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              {t('settings.notifications.system.enable')}
            </SettingsButton>
          ) : permission === 'granted' ? (
            <SettingsButton onClick={() => void handleTest()} disabled={busy}>
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Bell className="size-4" />
              )}
              {t('settings.notifications.system.sendTest')}
            </SettingsButton>
          ) : null}
        </SettingsRow>
      </SettingsRows>

      {/* The words the test sends, the way a system would show them. */}
      <div className="mt-2 grid max-w-[420px] grid-cols-[40px_minmax(0,1fr)] items-center gap-3 rounded-2xl bg-solid px-3.5 py-3 text-solid-foreground">
        <img
          src="/logo192.png"
          alt=""
          width={40}
          height={40}
          className="size-10 rounded-[11px]"
        />
        <p className="min-w-0 text-[13.5px] leading-[1.35]">
          <b className="block text-[14.5px] font-semibold">
            {t('settings.notifications.system.testTitle')}
          </b>
          {t('settings.notifications.system.testBody')}
        </p>
      </div>
      {permission === 'denied' ? null : <FeedbackLine feedback={feedback} />}
    </>
  )
}

// ── Not connected ────────────────────────────────────────────────────

function ConnectForm() {
  const { t } = useTranslation()
  const [token, setToken] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [feedback, setFeedback] = React.useState<Feedback>(null)
  const [enrollOpen, setEnrollOpen] = React.useState(false)
  const pendingAction = React.useRef<(() => void) | null>(null)

  const handleConnect = async () => {
    const trimmed = token.trim()
    if (!looksLikeBotToken(trimmed)) {
      setFeedback({
        type: 'error',
        message: t('settings.notifications.telegram.invalidToken'),
      })
      return
    }

    setBusy(true)
    setFeedback(null)
    try {
      await connectTelegramBot(trimmed)
      setToken('')
    } catch (error) {
      // A browser profile with no vault protector cannot hold a credential at
      // all. Enroll, then repeat the connect the user already asked for.
      if (isVaultEnrollmentRequired(error)) {
        pendingAction.current = () => void handleConnect()
        setEnrollOpen(true)
        return
      }
      setFeedback({
        type: 'error',
        message: describeError(error, t, 'connectFailed'),
      })
    } finally {
      setBusy(false)
    }
  }

  const steps = [
    t('settings.notifications.telegram.setup.step1'),
    t('settings.notifications.telegram.setup.step2'),
    t('settings.notifications.telegram.setup.step3'),
  ]

  return (
    <>
      <ol className="mt-3.5 grid gap-[9px]">
        {steps.map((step, index) => (
          <li
            key={step}
            className="grid grid-cols-[30px_minmax(0,1fr)] items-center gap-3 text-[14.5px] leading-[1.35]"
          >
            <span className="flex size-[30px] items-center justify-center rounded-[9px] bg-card font-display text-[15px] leading-none font-semibold">
              {index + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>

      <form
        className="mt-4 grid gap-2 @[560px]/set:grid-cols-[minmax(0,1fr)_auto_auto]"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy) void handleConnect()
        }}
      >
        {/* 16px below md: this field is on the phone's settings screen too,
            and anything smaller makes iOS zoom in when it is focused. */}
        <SecretInput
          value={token}
          disabled={busy}
          onChange={(event) => setToken(event.target.value)}
          placeholder={t('settings.notifications.telegram.tokenPlaceholder')}
          aria-label={t('settings.notifications.telegram.setup.step3')}
          className="max-md:text-[16px]"
        />
        <SettingsButton
          type="submit"
          variant="default"
          disabled={busy || token.trim() === ''}
          className="h-11"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {t('settings.notifications.telegram.connect')}
        </SettingsButton>
        <SettingsButton
          className="h-11"
          nativeButton={false}
          render={
            <a
              href="https://t.me/BotFather"
              target="_blank"
              rel="noreferrer noopener"
            />
          }
        >
          {t('settings.notifications.telegram.openBotFather')}
          <ExternalLink className="size-3.5" />
        </SettingsButton>
      </form>

      <FeedbackLine feedback={feedback} />

      {/* The dialog closes itself before it reports success, so clearing the
          pending action on close would drop the very retry it exists for.
          Only `onEnrolled` consumes it, and only a real enrollment fires that
          — a cancelled dialog just leaves a closure nothing will call. */}
      <VaultEnrollmentDialog
        open={enrollOpen}
        onOpenChange={setEnrollOpen}
        onEnrolled={() => {
          const resume = pendingAction.current
          pendingAction.current = null
          resume?.()
        }}
      />
    </>
  )
}

// ── Connected ────────────────────────────────────────────────────────

function Connected() {
  const { t } = useTranslation()
  const connection = useTelegramConnection()
  const [feedback, setFeedback] = React.useState<Feedback>(null)
  const [busy, setBusy] = React.useState<'test' | 'disconnect' | null>(null)

  if (!connection) return null

  const handleTest = async () => {
    setBusy('test')
    setFeedback(null)
    try {
      const token = await readTelegramToken()
      const chatId = connection.chat?.id
      if (!token || !chatId) {
        setFeedback({
          type: 'error',
          message: t('settings.notifications.telegram.noChatYet'),
        })
        return
      }
      // The real formatter, so the test shows exactly what an alert looks like
      // in the chat — including the severity marker and the footer.
      await sendTelegramText(
        token,
        chatId,
        formatTelegramMessage({
          ruleId: 'test',
          ruleName: t('settings.notifications.telegram.testRuleName'),
          title: t('settings.notifications.telegram.testTitle'),
          body: t('settings.notifications.telegram.testBody'),
          severity: 'success',
          timestamp: Date.now(),
          payload: { eventType: 'test', timestamp: Date.now(), data: {} },
        }),
      )
      setFeedback({
        type: 'success',
        message: t('settings.notifications.telegram.testSent'),
      })
    } catch (error) {
      setFeedback({
        type: 'error',
        message: describeError(error, t, 'testFailed'),
      })
    } finally {
      setBusy(null)
    }
  }

  const handleDisconnect = async () => {
    setBusy('disconnect')
    setFeedback(null)
    try {
      await disconnectTelegram()
    } catch (error) {
      setFeedback({
        type: 'error',
        message: t('settings.notifications.telegram.disconnectFailed'),
      })
      console.warn('[telegram] disconnect failed:', error)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <SettingsRows>
        <SettingsRow
          title={
            <span className="flex items-center gap-2">
              <Check aria-hidden className="size-[18px] shrink-0" />
              <span className="truncate">{connection.botName}</span>
            </span>
          }
          description={`@${connection.botUsername}`}
        >
          <SettingsButton
            onClick={() => void handleDisconnect()}
            disabled={busy !== null}
          >
            {busy === 'disconnect' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Trash2 className="size-4" />
            )}
            {t('settings.notifications.telegram.disconnect')}
          </SettingsButton>
        </SettingsRow>
        <ChatLink onFeedback={setFeedback} />
      </SettingsRows>

      {connection.chat ? (
        <SettingsButton
          className="mt-2"
          onClick={() => void handleTest()}
          disabled={busy !== null}
        >
          {busy === 'test' ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Send className="size-4" />
          )}
          {t('settings.notifications.telegram.sendTest')}
        </SettingsButton>
      ) : null}

      <FeedbackLine feedback={feedback} />
    </>
  )
}

// ── Chat linking ─────────────────────────────────────────────────────

/**
 * Turning "press Start in Telegram" into a chat id.
 *
 * `getUpdates` is the only way a bot learns about a chat, and it only answers
 * after the user has spoken to the bot first — that is Telegram's design, not
 * a limitation here. So the flow is: open the bot, press Start, and this polls
 * until the chat shows up. Groups work the same way once the bot is a member.
 */
function ChatLink({
  onFeedback,
}: {
  onFeedback: (feedback: Feedback) => void
}) {
  const { t } = useTranslation()
  const connection = useTelegramConnection()
  const [polling, setPolling] = React.useState(false)
  const [found, setFound] = React.useState<Array<TelegramChat>>([])
  const abortRef = React.useRef<AbortController | null>(null)

  // A poll that outlives the dialog is a fetch loop nobody is watching.
  React.useEffect(() => () => abortRef.current?.abort(), [])

  const linked = connection?.chat ?? null

  const startPolling = async () => {
    const token = await readTelegramToken()
    if (!token) return

    const controller = new AbortController()
    abortRef.current?.abort()
    abortRef.current = controller
    setPolling(true)
    setFound([])
    onFeedback(null)

    const deadline = Date.now() + CHAT_POLL_TIMEOUT_MS
    try {
      while (!controller.signal.aborted && Date.now() < deadline) {
        const chats = await fetchRecentChats(token, controller.signal)
        if (chats.length === 1) {
          setTelegramChat(chats[0])
          setFound([])
          onFeedback({
            type: 'success',
            message: t('settings.notifications.telegram.chatLinked', {
              chat: chats[0].title,
            }),
          })
          return
        }
        if (chats.length > 1) {
          // Several chats have talked to this bot. Picking one for the user
          // would be a coin flip, so show them and let them choose.
          setFound(chats)
          return
        }
        await new Promise((resolve) =>
          setTimeout(resolve, CHAT_POLL_INTERVAL_MS),
        )
      }
      if (!controller.signal.aborted) {
        onFeedback({
          type: 'error',
          message: t('settings.notifications.telegram.chatTimeout'),
        })
      }
    } catch (error) {
      if (controller.signal.aborted) return
      onFeedback({
        type: 'error',
        message: describeError(error, t, 'chatFailed'),
      })
    } finally {
      if (abortRef.current === controller) abortRef.current = null
      setPolling(false)
    }
  }

  const botLink = connection?.botUsername
    ? `https://t.me/${connection.botUsername}`
    : null

  return (
    <>
      <SettingsRow
        title={t('settings.notifications.telegram.chatTitle')}
        description={
          linked
            ? t('settings.notifications.telegram.chatLinkedTo', {
                chat: linked.title,
                id: linked.id,
              })
            : t('settings.notifications.telegram.chatHelp')
        }
      >
        {botLink ? (
          <SettingsButton
            // Rendered as an anchor, so Base UI must not assume a native
            // <button>: it warns about the lost semantics otherwise.
            nativeButton={false}
            render={
              <a href={botLink} target="_blank" rel="noreferrer noopener" />
            }
          >
            {t('settings.notifications.telegram.openChat')}
            <ExternalLink className="size-3.5" />
          </SettingsButton>
        ) : null}
        <SettingsButton
          variant={linked ? 'outline' : 'default'}
          onClick={() => void startPolling()}
          disabled={polling}
        >
          {polling ? <Loader2 className="size-4 animate-spin" /> : null}
          {polling
            ? t('settings.notifications.telegram.waitingForStart')
            : linked
              ? t('settings.notifications.telegram.relink')
              : t('settings.notifications.telegram.detectChat')}
        </SettingsButton>
        {polling ? (
          <SettingsButton onClick={() => abortRef.current?.abort()}>
            {t('settings.notifications.telegram.cancel')}
          </SettingsButton>
        ) : null}
      </SettingsRow>

      {found.length > 0 ? (
        <div className="border-t border-key pt-3 pb-2">
          <p className="text-[13.5px] leading-[1.4] text-muted-foreground">
            {t('settings.notifications.telegram.pickChat')}
          </p>
          <div className="mt-2 grid gap-1.5">
            {found.map((chat) => (
              <button
                key={chat.id}
                type="button"
                className="flex w-full cursor-pointer items-center gap-3 rounded-[13px] bg-card px-4 py-3 text-left text-[15px] font-semibold transition-colors outline-hidden hover:bg-key focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  setTelegramChat(chat)
                  setFound([])
                  onFeedback({
                    type: 'success',
                    message: t('settings.notifications.telegram.chatLinked', {
                      chat: chat.title,
                    }),
                  })
                }}
              >
                <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                <span className="shrink-0 font-mono text-xs font-normal text-muted-foreground">
                  {chat.id}
                </span>
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  )
}

// ── Shared ───────────────────────────────────────────────────────────

function FeedbackLine({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null
  const bad = feedback.type === 'error'
  return (
    <div role="status">
      <SettingsNote
        icon={bad ? AlertTriangle : Check}
        tone={bad ? 'bad' : 'quiet'}
      >
        {feedback.message}
      </SettingsNote>
    </div>
  )
}
