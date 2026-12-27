// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'
import { AddPanel } from './add-panel'
import { findPane } from '@/lib/layout/moves'
import { usePaneContext } from '@/lib/layout/pane-context'
import { useLayout } from '@/lib/layout/context'

/** An empty square of a grid. It knows where the panel goes already. */
export function EmptyPlaceholderPane() {
  const { t } = useTranslation()
  const { paneId } = usePaneContext()
  const { layout, dispatch } = useLayout()
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="group/empty flex size-full flex-col items-center justify-center gap-2.5 rounded-chip bg-well text-[13px] font-medium text-muted-foreground transition-colors hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden aria-expanded:bg-raised"
          />
        }
      >
        <Plus className="size-5" />
        {t('layout.emptyPlaceholder')}
      </PopoverTrigger>
      <PopoverContent
        align="center"
        className="block max-h-[min(640px,calc(var(--available-height)-10px))] w-auto bg-transparent p-0 shadow-none"
      >
        <AddPanel
          onTake={(paneType, _at, overrides) => {
            setOpen(false)
            const cell = findPane(layout, paneId)?.cell
            if (cell) {
              dispatch({
                type: 'ADD_PANE',
                paneType,
                targetCellId: cell.id,
                overrides,
              })
            }
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
