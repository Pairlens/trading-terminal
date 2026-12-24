// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'

import { PaneEmpty } from '@/components/panes/pane-primitives'

type BottomPanelPlaceholderProps = {
  icon: LucideIcon
  title: string
  description?: string
}

export function BottomPanelPlaceholder({
  icon,
  title,
  description,
}: BottomPanelPlaceholderProps) {
  const { t } = useTranslation()
  return (
    <PaneEmpty
      body={description ?? t('common.comingSoon')}
      icon={icon}
      title={title}
    />
  )
}
