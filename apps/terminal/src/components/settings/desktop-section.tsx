// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { AlertTriangle, Info, LogOut, Power } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import {
  Choice,
  Choices,
  SettingsButton,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
  TWO_UP,
} from './settings-kit'
import type { CloseBehavior } from '@/lib/settings/close-behavior'
import { requestQuitApp } from '@/lib/settings/close-behavior'
import { useCloseBehavior } from '@/hooks/use-close-behavior'
import { isLinuxDesktop, isMacDesktop } from '@/lib/platform'

/**
 * Desktop settings: currently one decision, and a consequential one.
 *
 * The copy here has a job beyond labelling a radio: closing the last window
 * used to stop every bot, alert and in-flight workflow without saying so.
 * Whichever option is selected, the user should be able to read what keeps
 * running and what does not.
 */
export function DesktopSection() {
  const { t } = useTranslation()
  const { info, pending, refused, setBehavior } = useCloseBehavior()

  const behavior: CloseBehavior = info?.behavior ?? 'quit'
  const trayRequired = info?.trayRequired ?? !isMacDesktop
  // "No tray exists" is only a failure when background mode is the one in
  // force. Linux defaults to quit-on-close, so nothing ever tries to build a
  // tray there — reporting that as a broken tray would greet every healthy
  // Linux install with an error, and would hide the Linux caveat below.
  const trayMissing =
    behavior === 'background' && trayRequired && !info?.trayAvailable

  const options: Array<{
    value: CloseBehavior
    Icon: typeof Power
    label: string
    description: string
  }> = [
    {
      value: 'quit',
      Icon: Power,
      label: t('settings.desktop.closeBehavior.quit'),
      description: t('settings.desktop.closeBehavior.quitDescription'),
    },
    {
      value: 'background',
      Icon: LogOut,
      label: t('settings.desktop.closeBehavior.background'),
      description: trayRequired
        ? t('settings.desktop.closeBehavior.backgroundDescriptionTray')
        : t('settings.desktop.closeBehavior.backgroundDescriptionDock'),
    },
  ]

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.desktop.closeBehavior.title')}
        description={t('settings.desktop.closeBehavior.description')}
      />
      <Choices
        label={t('settings.desktop.closeBehavior.title')}
        className={cn('mt-[22px]', TWO_UP)}
        value={behavior}
        disabled={pending || !info}
        onChange={(next: CloseBehavior) => setBehavior(next)}
      >
        {options.map(({ value, Icon, label, description }) => (
          <Choice
            key={value}
            value={value}
            before={<Icon aria-hidden className="mb-5 size-6" />}
            title={label}
            description={description}
          />
        ))}
      </Choices>

      <SettingsNote icon={Info}>
        {t('settings.desktop.closeBehavior.alwaysQuitsNote')}
        {/* Only Linux can plausibly have no tray at all, so only Linux gets
            warned in advance. Everywhere else the affordance is guaranteed. */}
        {isLinuxDesktop && !trayMissing
          ? ` ${t('settings.desktop.closeBehavior.trayNeeded')}`
          : null}
      </SettingsNote>
      {trayMissing || refused ? (
        <SettingsNote icon={AlertTriangle} tone="caution">
          {t('settings.desktop.closeBehavior.trayUnavailable')}
        </SettingsNote>
      ) : null}

      {/* macOS already has ⌘Q in the app menu; a second Quit button there would
          be redundant. Windows/Linux ship without a window menu, so this (and
          Ctrl+Q) is how an explicit quit is reachable at all. */}
      {isMacDesktop ? null : (
        <SettingsRows className="mt-6">
          <SettingsRow
            title={t('settings.desktop.quit.title')}
            description={t('settings.desktop.quit.description')}
          >
            {/* The armed-bots confirmation lives in the global
                <QuitConfirm />, so this button and the Ctrl+Q accelerator
                cannot drift apart. */}
            <SettingsButton onClick={() => requestQuitApp()}>
              <Power className="size-4" />
              {t('settings.desktop.quit.button')}
            </SettingsButton>
          </SettingsRow>
        </SettingsRows>
      )}
    </SettingsPage>
  )
}
