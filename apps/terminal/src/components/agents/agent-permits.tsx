// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '@pairlens/ui/components/ui/switch'

import type { TFunction } from 'i18next'
import type { Permit } from '@/lib/agents/permits'
import { SettingsRow, SettingsRows } from '@/components/settings/settings-kit'
import { ALWAYS, PERMITS } from '@/lib/agents/permits'
import { requestTradingSetup } from '@/lib/trading-readiness'

/** Whole literals, so the audit of the translations can see them. */
function wordsFor(permit: Permit, t: TFunction): [string, string] {
  switch (permit) {
    case 'look':
      return [t('agents.may.look'), t('agents.may.lookDescription')]
    case 'accounts':
      return [t('agents.may.accounts'), t('agents.may.accountsDescription')]
    case 'screen':
      return [t('agents.may.screen'), t('agents.may.screenDescription')]
    case 'build':
      return [t('agents.may.build'), t('agents.may.buildDescription')]
    case 'orders':
      return [t('agents.may.orders'), t('agents.may.ordersDescription')]
  }
}

export function AgentPermits({
  may,
  onChange,
}: {
  may: ReadonlyArray<Permit>
  onChange: (may: Array<Permit>) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const set = async (permit: Permit, on: boolean) => {
    // "Before you trade" comes first here as well. The order path asks again.
    if (permit === 'orders' && on && !(await requestTradingSetup('order'))) {
      return
    }
    onChange(PERMITS.filter((it) => (it === permit ? on : may.includes(it))))
  }
  return (
    <SettingsRows>
      {PERMITS.map((permit) => {
        const [title, description] = wordsFor(permit, t)
        return (
          <SettingsRow
            key={permit}
            title={title}
            description={description}
            labelFor={`${id}-${permit}`}
          >
            <Switch
              id={`${id}-${permit}`}
              aria-label={title}
              checked={may.includes(permit)}
              disabled={permit === ALWAYS}
              onCheckedChange={(on) => void set(permit, on)}
            />
          </SettingsRow>
        )
      })}
    </SettingsRows>
  )
}
