// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import { SUPPORTED_LANGUAGES, applyLanguage } from '@/lib/settings/languages'

export function useLanguage() {
  const { i18n: instance } = useTranslation()

  return {
    currentLanguage: instance.language,
    changeLanguage: applyLanguage,
    languages: SUPPORTED_LANGUAGES,
  }
}
