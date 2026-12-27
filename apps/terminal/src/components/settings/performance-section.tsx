// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Switch } from '@pairlens/ui/components/ui/switch'

import {
  Choice,
  Choices,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
  THREE_UP,
} from './settings-kit'
import type { CSSProperties } from 'react'
import type { PerformanceMode } from '@/lib/settings/performance-modes'
import { useIdleGuardEnabled } from '@/components/idle-guard'
import { usePerformanceMode } from '@/hooks/use-performance-mode'
import { PERFORMANCE_MODES } from '@/lib/settings/performance-modes'
import './settings.css'

/**
 * What each rate looks like and what it costs. `beats` is how often a price
 * arrives, drawn over the same stretch of time.
 */
const RATES: Record<
  PerformanceMode,
  { beats: number; batteryKey: string; time: string; left: number }
> = {
  performance: {
    beats: 40,
    batteryKey: 'settings.performance.batteryFast',
    time: '5s',
    left: 0.12,
  },
  balanced: {
    beats: 16,
    batteryKey: 'settings.performance.batteryEasier',
    time: '9s',
    left: 0.45,
  },
  'energy-saver': {
    beats: 4,
    batteryKey: 'settings.performance.batteryEasiest',
    time: '16s',
    left: 0.74,
  },
}

const HEIGHTS = [64, 40, 52, 30, 58, 44, 36]

function Beats({ count }: { count: number }) {
  return (
    <svg viewBox="0 0 240 70" aria-hidden className="mb-5 block w-full">
      {Array.from({ length: count }, (_, i) => {
        const height = HEIGHTS[(i * 3) % HEIGHTS.length]
        return (
          <rect
            key={i}
            x={(i * 240) / count}
            y={35 - height / 2}
            width={3.4}
            height={height}
            rx={1.7}
            fill="currentColor"
          />
        )
      })}
    </svg>
  )
}

export function PerformanceSection() {
  const { t } = useTranslation()
  const { mode, setMode } = usePerformanceMode()
  const [idleGuardEnabled, setIdleGuardEnabled] = useIdleGuardEnabled()

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.performance.title')}
        description={t('settings.performance.description')}
      />
      <Choices
        label={t('settings.performance.title')}
        className={cn('mt-[22px]', THREE_UP)}
        value={mode}
        onChange={setMode}
      >
        {PERFORMANCE_MODES.map(({ value, labelKey, descKey }) => {
          const rate = RATES[value]
          return (
            <Choice
              key={value}
              value={value}
              before={<Beats count={rate.beats} />}
              title={t(labelKey)}
              description={t(descKey)}
            >
              <span className="mt-auto flex items-center gap-2.5 pt-[18px] text-[13px] leading-[1.2] font-semibold">
                <span
                  aria-hidden
                  style={
                    {
                      '--rate-time': rate.time,
                      '--rate-left': rate.left,
                    } as CSSProperties
                  }
                  className="rate-battery relative h-[18px] w-[34px] shrink-0 rounded-[5px] bg-current p-[3px] after:absolute after:top-[5px] after:-right-1 after:h-2 after:w-[3px] after:rounded-r-[2px] after:bg-current"
                >
                  <i className="block h-full rounded-[2.5px] bg-card group-data-checked/choice:bg-primary" />
                </span>
                {t(rate.batteryKey)}
              </span>
            </Choice>
          )
        })}
      </Choices>
      <SettingsRows className="mt-[22px]">
        <SettingsRow
          title={t('settings.performance.idleGuardTitle')}
          description={t('settings.performance.idleGuardDescription')}
          labelFor="idle-guard"
        >
          <Switch
            id="idle-guard"
            checked={idleGuardEnabled}
            onCheckedChange={setIdleGuardEnabled}
          />
        </SettingsRow>
      </SettingsRows>
    </SettingsPage>
  )
}
