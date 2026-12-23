// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { Handle, Position } from '@xyflow/react'
import { ArrowUpDown } from 'lucide-react'
import { cn } from '@pairlens/ui'
import { Badge } from '@pairlens/ui/components/ui/badge'
import { useNotificationStepDataUpdate } from '../use-step-data'
import type { NodeProps } from '@xyflow/react'

export function PriceConditionStep({ id, data }: NodeProps) {
  const { t } = useTranslation()
  const direction = (data.direction as string) ?? 'above'
  const price = (data.price as number) ?? 0

  const directionOptions = [
    { value: 'above', label: t('notifications.builder.above') },
    { value: 'below', label: t('notifications.builder.below') },
  ] as const

  const updateStepData = useNotificationStepDataUpdate()
  const handleChange = (key: string, value: unknown) =>
    updateStepData(id, { [key]: value })

  return (
    <div
      className={cn(
        'w-[200px] rounded-lg border border-transparent bg-card px-3 py-2.5',
        'shadow-sm shadow-amber-500/10',
        !!data.disconnected && 'border-transparent opacity-60',
        !!data.isNew && 'ring-1 ring-caution/50',
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!size-3 !rounded-full !border-2 !border-amber-500 !bg-background"
      />

      <div className="flex items-center gap-2">
        <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-well">
          <ArrowUpDown className="size-3.5 text-caution" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-foreground">
            {t('notifications.builder.steps.priceCondition.title')}
          </div>
        </div>
        <Badge
          variant="outline"
          className="border-transparent text-[11px] text-caution"
        >
          {t('notifications.builder.category.condition')}
        </Badge>
      </div>

      <div className="mt-2 space-y-1.5">
        {/* Direction */}
        <div>
          <div className="text-[11px] font-medium text-muted-foreground">
            {t('notifications.builder.direction')}
          </div>
          <div className="nodrag nopan nowheel mt-0.5 flex overflow-hidden rounded border border-border text-[11px]">
            {directionOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={cn(
                  'flex-1 px-1.5 py-0.5 transition-colors',
                  direction === opt.value
                    ? 'bg-well text-caution'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                onClick={() => handleChange('direction', opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Price */}
        <div>
          <div className="text-[11px] font-medium text-muted-foreground">
            {t('positions.price')}
          </div>
          <input
            type="number"
            min={0}
            step={0.01}
            className="nodrag nopan nowheel mt-0.5 h-6 w-full rounded border border-border bg-background px-1.5 font-mono text-[11px] text-foreground outline-none focus:border-primary"
            value={price}
            onChange={(e) =>
              handleChange('price', parseFloat(e.target.value) || 0)
            }
          />
        </div>
      </div>

      {/* Pass handle (bottom-left) */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="pass"
        style={{ left: '33%' }}
        className="!size-3 !rounded-full !border-2 !border-emerald-500 !bg-emerald-500"
      />

      {/* Fail handle (bottom-right) */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="fail"
        style={{ left: '67%' }}
        className="!size-3 !rounded-full !border-2 !border-red-500 !bg-red-500"
      />
    </div>
  )
}
