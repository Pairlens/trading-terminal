// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import {
  Choice,
  Choices,
  SettingsPage,
  SettingsTitle,
  THREE_UP,
} from './settings-kit'
import type { DisplayCurrency } from '@/hooks/use-display-currency'
import {
  DISPLAY_CURRENCIES,
  useDisplayCurrency,
} from '@/hooks/use-display-currency'

/** "Euro", in the language of the terminal. */
function currencyName(code: DisplayCurrency, fallback: string, locale: string) {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'currency' }).of(code)
    if (!name || name === code) return fallback
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)
  } catch {
    return fallback
  }
}

export function CurrencySection() {
  const { t, i18n } = useTranslation()
  const { currency, setCurrency } = useDisplayCurrency()

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.currency.title')}
        description={t('settings.currency.description')}
      />
      <Choices
        label={t('settings.currency.title')}
        className={cn('mt-[22px]', THREE_UP)}
        value={currency}
        onChange={setCurrency}
      >
        {DISPLAY_CURRENCIES.map(({ code, label, symbol }) => (
          <Choice
            key={code}
            value={code}
            className="h-[104px] flex-row-reverse items-center justify-between px-5 @[640px]/set:h-[250px] @[640px]/set:flex-col @[640px]/set:items-start @[640px]/set:pt-7 @[640px]/set:pb-[18px]"
          >
            <span
              aria-hidden
              className="font-display text-[72px] leading-[0.8] font-bold tracking-[-0.06em] @[640px]/set:text-[140px]"
            >
              {symbol}
            </span>
            <span>
              <b className="block font-display text-lg leading-[1.1] font-semibold tracking-[-0.035em]">
                {currencyName(code, label, i18n.language)}
              </b>
              <span className="mt-1 block text-[13.5px] text-muted-foreground group-data-checked/choice:text-current">
                {code}
              </span>
            </span>
          </Choice>
        ))}
      </Choices>
    </SettingsPage>
  )
}
