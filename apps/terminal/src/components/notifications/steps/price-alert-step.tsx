// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { Handle, Position } from '@xyflow/react'
import { ArrowDown, ArrowUp, TrendingUp } from 'lucide-react'
import { cn } from '@pairlens/ui'
import { Badge } from '@pairlens/ui/components/ui/badge'
import { useNotificationStepDataUpdate } from '../use-step-data'
import type { NodeProps } from '@xyflow/react'

export function PriceAlertStep({ id, data }: NodeProps) {
  const { t } = useTranslation()
  const direction = (data.direction as string) ?? 'above'
  const price = (data.price as number) ?? 0

  const updateStepData = useNotificationStepDataUpdate()
  const handleChange = (key: string, value: unknown) =>
    updateStepData(id, { [key]: value })

  const DirectionIcon = direction === 'above' ? ArrowUp : ArrowDown

  return (
    <div
      className={cn(
        'w-[200px] rounded-lg border border-transparent bg-card px-3 py-2.5',
        'shadow-sm shadow-emerald-500/10',
        !!data.disconnected && 'border-transparent opacity-60',
        !!data.isNew && 'ring-1 ring-up/50',
      )}
    >
      <div className="flex items-center gap-2">
        <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-up-wash">
          <TrendingUp className="size-3.5 text-up" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-foreground">
            {t('notifications.builder.steps.priceAlert.title')}
          </div>
        </div>
        <Badge
          variant="outline"
          className="border-transparent text-[11px] text-up"
        >
          {t('notifications.builder.category.event')}
        </Badge>
      </div>

      <div className="mt-2 space-y-1.5">
        {/* Direction */}
        <div>
          <div className="text-[11px] font-medium text-muted-foreground">
            {t('notifications.builder.direction')}
          </div>
          <div className="nodrag nopan nowheel mt-0.5 flex overflow-hidden rounded border border-border text-[11px]">
            <button
              type="button"
              className={cn(
                'flex flex-1 items-center justify-center gap-1 px-1.5 py-0.5 transition-colors',
                direction === 'above'
                  ? 'bg-up-wash text-up'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => handleChange('direction', 'above')}
            >
              <ArrowUp className="size-2.5" />
              {t('notifications.builder.above')}
            </button>
            <button
              type="button"
              className={cn(
                'flex flex-1 items-center justify-center gap-1 px-1.5 py-0.5 transition-colors',
                direction === 'below'
                  ? 'bg-down-wash text-down'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => handleChange('direction', 'below')}
            >
              <ArrowDown className="size-2.5" />
              {t('notifications.builder.below')}
            </button>
          </div>
        </div>

        {/* Price */}
        <div>
          <div className="text-[11px] font-medium text-muted-foreground">
            {t('positions.price')}
          </div>
          <div className="mt-0.5 flex items-center gap-1">
            <DirectionIcon
              className={cn(
                'size-3 shrink-0',
                direction === 'above' ? 'text-up' : 'text-down',
              )}
            />
            <input
              type="number"
              min={0}
              step={0.01}
              className="nodrag nopan nowheel h-6 w-full rounded border border-border bg-background px-1.5 font-mono text-[11px] text-foreground outline-none focus:border-primary"
              value={price}
              onChange={(e) =>
                handleChange('price', parseFloat(e.target.value) || 0)
              }
            />
          </div>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="!size-3 !rounded-full !border-2 !border-emerald-500 !bg-background"
      />
    </div>
  )
}
