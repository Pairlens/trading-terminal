// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What Python said when a script did not run. */
import { useTranslation } from 'react-i18next'

import type { ReactNode } from 'react'

export function ScriptError({
  error,
  action,
}: {
  error: { message: string; traceback?: string }
  action?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div
      role="alert"
      className="flex min-h-0 flex-1 flex-col gap-2.5 px-[18px] pb-[18px]"
    >
      <div className="flex min-h-8 items-center gap-3">
        <h2 className="mr-auto text-[15px] font-semibold text-down-text">
          {t('indicatorsPage.errorTitle')}
        </h2>
        {action}
      </div>
      <pre className="min-h-0 overflow-auto rounded-[13px] bg-down-wash p-3.5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap select-text">
        {error.traceback?.trim() || error.message}
      </pre>
    </div>
  )
}
