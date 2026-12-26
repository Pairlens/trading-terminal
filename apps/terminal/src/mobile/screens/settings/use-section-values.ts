// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the sections of Settings are set to, for the ones where a word says it.
 * The others have nothing under their name: a value for each of them would
 * turn the list into a table.
 */
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'

import type { SettingsNavId } from '@/components/settings/settings-nav'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { useAiName } from '@/components/ai/use-ai-name'
import { useDisplayCurrency } from '@/hooks/use-display-currency'
import { useLanguage } from '@/hooks/use-language'
import { countryName } from '@/lib/countries'
import { getCountrySetting } from '@/lib/region-settings'
import { useRiskConfigStore } from '@/stores/risk-config-store'

const COLOUR_MODE: Record<string, string | undefined> = {
  light: 'settings.appearance.light',
  dark: 'settings.appearance.dark',
  system: 'settings.appearance.system',
}

export function useSectionValues(): Partial<Record<SettingsNavId, string>> {
  const { t, i18n } = useTranslation()
  const { theme } = useTheme()
  const { currency } = useDisplayCurrency()
  const { currentLanguage, languages } = useLanguage()
  const maxPositionSize = useRiskConfigStore((s) => s.maxPositionSize)
  const choice = useAiChoice(null)
  const aiName = useAiName()

  const mode = theme ? COLOUR_MODE[theme] : undefined
  const country = getCountrySetting()
  return {
    ai: choice ? aiName(choice.provider.manifest) : undefined,
    risk:
      maxPositionSize > 0
        ? t('mobile.settings.perOrder', { percent: maxPositionSize })
        : undefined,
    appearance: mode ? t(mode) : undefined,
    language: languages.find(({ code }) => code === currentLanguage)
      ?.nativeName,
    region: country ? countryName(country, i18n.language) : undefined,
    currency,
  }
}
