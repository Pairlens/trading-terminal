// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import './installing.css'

/** The Install button while it works: it fills up with the work itself. */
export function InstallingButton({
  done = false,
  className,
}: {
  done?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const word = t('pluginStore.installing')
  return (
    <span
      role="status"
      className={cn(
        'relative isolate inline-flex items-center justify-center overflow-hidden rounded-xl bg-[color-mix(in_srgb,var(--primary)_32%,var(--card))] font-semibold whitespace-nowrap text-foreground select-none',
        className,
      )}
    >
      {word}
      <span
        aria-hidden
        data-done={done || undefined}
        className="install-fill absolute inset-0 flex items-center justify-center bg-primary text-primary-foreground"
      >
        {word}
      </span>
    </span>
  )
}
