// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The name of a sheet over the chart, and the way out of it. */
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '../primitives/phone-kit'

export function SheetHead({
  title,
  onClose,
}: {
  title: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <header className="flex flex-none items-center gap-2 px-4 pt-2.5 pb-1.5">
      <h1 className="min-w-0 flex-1 truncate font-display text-[40px] leading-[1.1] font-bold tracking-[-0.055em]">
        {title}
      </h1>
      <IconButton
        icon={X}
        label={t('mobile.shell.dismiss')}
        onClick={onClose}
      />
    </header>
  )
}
