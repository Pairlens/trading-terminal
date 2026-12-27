// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Under a sign-in that waits for a security key or a passkey, which this
 * system does not let the panel use. The page itself only says that something
 * went wrong, so this says what, and the way around it.
 */
import { useEffect } from 'react'
import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { openExternalUrl } from '@/lib/platform'
import { track } from '@/lib/analytics-events'

/** Google's own page for it. It works where somebody is signed in already. */
const CODE_PAGE = 'https://g.co/sc'

export function KeyNote() {
  const { t } = useTranslation()
  useEffect(() => track('web_key_refused', { then: 'told' }), [])
  return (
    <div
      role="status"
      className="mt-1.5 flex shrink-0 items-start gap-2.5 rounded-chip bg-well p-3"
    >
      <KeyRound className="mt-0.5 size-4 shrink-0 text-quiet" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-snug">{t('webPane.key.note')}</p>
        <button
          type="button"
          onClick={() => {
            track('web_key_refused', { then: 'code' })
            void openExternalUrl(CODE_PAGE)
          }}
          className="mt-2 h-8 cursor-pointer rounded-pick bg-solid px-3 text-[13px] font-semibold text-solid-foreground transition-transform duration-100 outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5"
        >
          {t('webPane.key.code')}
        </button>
      </div>
    </div>
  )
}
