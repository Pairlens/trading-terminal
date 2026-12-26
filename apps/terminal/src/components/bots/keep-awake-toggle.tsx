// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The switch that decides whether Pairlens holds this machine open while bots
 * are armed.
 *
 * It lives with the bot list rather than off in settings, because it is the
 * answer to the problem that surface describes. A user reading "your bots stop
 * if this computer sleeps" should find the remedy in the same breath, not have
 * to go looking for it.
 *
 * Desktop only. A browser tab cannot make that promise — the Wake Lock API
 * keeps the *screen* on, which is a different thing — so there the switch is
 * disabled and says so instead of pretending.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Switch } from '@pairlens/ui/components/ui/switch'

import {
  canBlockSleep,
  isKeepAwakeEnabled,
  refreshSleepBlocked,
  setKeepAwakeEnabled,
  subscribeKeepAwake,
} from '@/lib/keep-awake'

export function KeepAwakeToggle({ armed }: { armed: boolean }) {
  const { t } = useTranslation()
  const [enabled, setEnabled] = useState(isKeepAwakeEnabled)

  useEffect(() => {
    // Another window may hold the same preference; mirror it either way.
    const stop = subscribeKeepAwake(setEnabled)
    // The webview can reload without the process restarting, which would leave
    // the Rust-side assertion and this switch disagreeing.
    void refreshSleepBlocked()
    return stop
  }, [])

  const label = t('botsPage.keepAwakeLabel')
  const hint = canBlockSleep
    ? enabled
      ? armed
        ? t('botsPage.keepAwakeActive')
        : t('botsPage.keepAwakeIdle')
      : t('botsPage.keepAwakeOff')
    : t('botsPage.keepAwakeUnsupported')

  return (
    <label
      className={cn(
        'flex items-center gap-3 px-2',
        canBlockSleep && 'cursor-pointer',
      )}
    >
      {/* The hint carries the "why" for the disabled case too, so a disabled
          switch needs no tooltip, which is just as well: tooltips on disabled
          controls often never fire. */}
      <span className="min-w-0 flex-1">
        <b className="block text-[13px] leading-[1.35] font-semibold">
          {label}
        </b>
        <span className="block text-[12.5px] leading-[1.4] text-pretty text-muted-foreground">
          {hint}
        </span>
      </span>
      <Switch
        checked={canBlockSleep && enabled}
        disabled={!canBlockSleep}
        onCheckedChange={(next) => setKeepAwakeEnabled(next === true)}
        aria-label={label}
        className="shrink-0 data-checked:bg-(--section-bots)"
      />
    </label>
  )
}
