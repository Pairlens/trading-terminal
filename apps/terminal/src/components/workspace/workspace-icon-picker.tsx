// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'

import {
  WORKSPACE_ICONS,
  getWorkspaceIcon,
} from '@/components/workspace/workspace-icons'

/** The square icon button + grid popover used beside a workspace name field. */
export function WorkspaceIconPicker({
  value,
  onChange,
  className,
}: {
  value: string
  onChange: (icon: string) => void
  className?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const Icon = getWorkspaceIcon(value)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className={cn('size-9 shrink-0', className)}
            aria-label={t('common.chooseIcon')}
          />
        }
      >
        <Icon className="size-4" />
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-52 p-2">
        <div className="grid grid-cols-5 gap-1">
          {Object.entries(WORKSPACE_ICONS).map(([iconName, IconComp]) => (
            <button
              key={iconName}
              type="button"
              aria-label={iconName}
              aria-pressed={value === iconName}
              className={cn(
                'flex size-8 cursor-pointer items-center justify-center rounded-pick text-muted-foreground transition-colors hover:text-foreground',
                value === iconName && 'bg-key text-foreground',
              )}
              onClick={() => {
                onChange(iconName)
                setOpen(false)
              }}
            >
              <IconComp className="size-4" />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
