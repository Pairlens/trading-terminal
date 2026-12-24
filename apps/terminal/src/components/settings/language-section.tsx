// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import { Choice, Choices, SettingsPage, SettingsTitle } from './settings-kit'
import { useLanguage } from '@/hooks/use-language'

export function LanguageSection() {
  const { t } = useTranslation()
  const { currentLanguage, changeLanguage, languages } = useLanguage()

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.language.title')}
        description={t('settings.language.description')}
      />
      {/* The name is written the way its own readers write it, and it is the
          big one: whoever lands in a language they cannot read has to find
          theirs at a glance. */}
      <Choices
        label={t('settings.language.title')}
        className="mt-[22px] grid-cols-2 @[640px]/set:grid-cols-3"
        value={currentLanguage}
        onChange={changeLanguage}
      >
        {languages.map((language) => (
          <Choice
            key={language.code}
            value={language.code}
            className="px-4 pt-[15px] pb-4"
          >
            <span
              lang={language.code}
              className="max-w-full font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.035em] text-balance @[640px]/set:text-[23px]"
            >
              {language.nativeName}
            </span>
            <span className="mt-1 text-[13.5px] text-muted-foreground group-data-checked/choice:text-current">
              {language.name}
            </span>
          </Choice>
        ))}
      </Choices>
    </SettingsPage>
  )
}
