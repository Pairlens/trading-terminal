// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every compared pair off the chart with one press. It asks nothing first,
 * because the message that says so can bring them back.
 */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { track } from '@/lib/analytics-events'
import { useOptionalChartActions } from '@/lib/chart-terminal-context'
import { toast } from '@/lib/messages'

export function useClearCompare(from: 'toolbar' | 'panel' | 'chart') {
  const { t } = useTranslation()
  const clear = useOptionalChartActions()?.clearCompareSymbols
  return useCallback(() => {
    if (!clear) return
    const bringBack = clear()
    track('compare_cleared', { from })
    toast.info(t('chart.compare.cleared'), {
      action: { label: t('messages.undo'), onClick: bringBack },
    })
  }, [clear, from, t])
}
