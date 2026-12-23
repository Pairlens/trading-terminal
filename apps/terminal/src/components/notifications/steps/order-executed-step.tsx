// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { Handle, Position } from '@xyflow/react'
import { ShoppingCart } from 'lucide-react'
import { cn } from '@pairlens/ui'
import { Badge } from '@pairlens/ui/components/ui/badge'
import { useNotificationStepDataUpdate } from '../use-step-data'
import type { NodeProps } from '@xyflow/react'

export function OrderExecutedStep({ id, data }: NodeProps) {
  const { t } = useTranslation()
  const side = (data.side as string) ?? 'any'
  const status = (data.status as string) ?? 'filled'

  const sideOptions = [
    { value: 'any', label: t('notifications.builder.any') },
    { value: 'buy', label: t('notifications.builder.buy') },
    { value: 'sell', label: t('notifications.builder.sell') },
  ] as const

  const statusOptions = [
    { value: 'any', label: t('notifications.builder.any') },
    { value: 'filled', label: t('positions.filled') },
    { value: 'partially_filled', label: t('positions.partiallyFilled') },
  ] as const

  const updateStepData = useNotificationStepDataUpdate()
  const handleChange = (key: string, value: unknown) =>
    updateStepData(id, { [key]: value })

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
          <ShoppingCart className="size-3.5 text-up" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-foreground">
            {t('notifications.builder.steps.orderExecuted.title')}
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
        {/* Side filter */}
        <div>
          <div className="text-[11px] font-medium text-muted-foreground">
            {t('positions.side')}
          </div>
          <div className="nodrag nopan nowheel mt-0.5 flex overflow-hidden rounded border border-border text-[11px]">
            {sideOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={cn(
                  'flex-1 px-1.5 py-0.5 transition-colors',
                  side === opt.value
                    ? 'bg-up-wash text-up'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                onClick={() => handleChange('side', opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Status filter */}
        <div>
          <div className="text-[11px] font-medium text-muted-foreground">
            {t('positions.status')}
          </div>
          <div className="nodrag nopan nowheel mt-0.5 flex overflow-hidden rounded border border-border text-[11px]">
            {statusOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={cn(
                  'flex-1 px-1.5 py-0.5 transition-colors',
                  status === opt.value
                    ? 'bg-up-wash text-up'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                onClick={() => handleChange('status', opt.value)}
              >
                {opt.label}
              </button>
            ))}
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
