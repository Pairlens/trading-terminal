// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How an alert reaches you, each way with the message as it will look there.
 */
import { Bell, BellRing, Monitor, Send } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Switch } from '@pairlens/ui/components/ui/switch'

import type { SimpleAlertChannels } from '@pairlens/notification-engine/simple-alerts'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useSystemNotificationPermission } from '@/hooks/use-system-notification-permission'
import { useTelegramConnection } from '@/hooks/use-telegram-connection'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

export type SaidMessage = { title: string; body: string }

export function AlertChannels({
  channels,
  message,
  onChange,
  className,
}: {
  channels: SimpleAlertChannels
  message: SaidMessage | null
  onChange: (channels: SimpleAlertChannels) => void
  className?: string
}) {
  const { t } = useTranslation()
  const telegram = useTelegramConnection()
  const openSettings = useSettingsDialogStore((s) => s.open)
  const { permission, request } = useSystemNotificationPermission()
  const unsupported = permission === 'unsupported'

  // An alert must not count on a channel that cannot exist here. The parent
  // passes a fresh callback every time, so it is read when it is needed.
  const change = useRef(onChange)
  change.current = onChange
  useEffect(() => {
    if (unsupported && channels.os) change.current({ ...channels, os: false })
  }, [unsupported, channels])

  return (
    <div className={cn('grid gap-2.5', className)}>
      <Channel
        icon={Bell}
        name={t('notifications.simple.channelToast')}
        on={channels.toast}
        onChange={(toast) => onChange({ ...channels, toast })}
      >
        {message ? (
          <div className="flex gap-[9px] rounded-xl bg-(--section) p-[9px] text-ink">
            <span className="grid size-[38px] shrink-0 place-items-center rounded-chip bg-ink text-(--section)">
              <BellRing className="size-5" strokeWidth={2.1} />
            </span>
            <Said message={message} />
          </div>
        ) : null}
      </Channel>
      <Channel
        icon={Monitor}
        name={t('notifications.simple.channelOs')}
        on={channels.os}
        disabled={unsupported}
        // From the press itself: a browser refuses the question otherwise.
        onChange={(os) => {
          if (os && permission === 'prompt') void request()
          onChange({ ...channels, os })
        }}
        note={
          unsupported
            ? t('settings.notifications.system.unsupportedHelp')
            : channels.os && permission === 'denied'
              ? t('notifications.simple.osBlocked')
              : undefined
        }
      >
        {message && permission !== 'denied' ? (
          <div className="rounded-xl bg-raised px-3 py-2">
            <Said message={message} />
          </div>
        ) : null}
      </Channel>
      <Channel
        icon={Send}
        name={t('notifications.simple.channelTelegram')}
        on={channels.telegram}
        onChange={(next) => onChange({ ...channels, telegram: next })}
        note={
          channels.telegram && !telegram
            ? t('notifications.builder.steps.telegram.notConnected')
            : undefined
        }
      >
        {!telegram ? (
          <Button
            variant="secondary"
            onClick={() => openSettings('notifications')}
          >
            {t('notifications.builder.steps.telegram.connect')}
          </Button>
        ) : message ? (
          <div className="w-fit max-w-full rounded-[13px_13px_13px_4px] bg-raised px-3 py-2">
            <Said message={message} />
          </div>
        ) : null}
      </Channel>
    </div>
  )
}

function Said({ message }: { message: SaidMessage }) {
  return (
    <p className="min-w-0 text-[12.5px] leading-[1.35] wrap-anywhere">
      <b className="block font-display text-[13.5px] font-semibold tracking-[-0.01em]">
        {message.title}
      </b>
      {message.body}
    </p>
  )
}

function Channel({
  icon: Icon,
  name,
  on,
  disabled,
  note,
  onChange,
  children,
}: {
  icon: LucideIcon
  name: string
  on: boolean
  disabled?: boolean
  note?: string
  onChange: (on: boolean) => void
  /** What arrives there. Only shown while it is on. */
  children?: ReactNode
}) {
  return (
    <div className="grid content-start gap-[9px] rounded-board bg-well px-[13px] py-[11px]">
      <label className="flex min-h-[26px] cursor-pointer items-center gap-2.5 text-[13px] font-semibold">
        <Icon className="size-[18px]" strokeWidth={2.1} />
        <span className="min-w-0 flex-1">{name}</span>
        <Switch
          checked={on}
          disabled={disabled}
          onCheckedChange={onChange}
          className="data-checked:bg-(--section)"
        />
      </label>
      {note ? (
        <p className="text-[12.5px] leading-[1.4] text-pretty text-caution">
          {note}
        </p>
      ) : null}
      {on ? children : null}
    </div>
  )
}
