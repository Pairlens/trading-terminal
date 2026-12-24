// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The steps you can add, in a bar at the bottom of the canvas. Press one and
 * it hangs under the step you have selected; in a browser you can also drag it
 * to a place of your own.
 *
 * A flow with many kinds of step puts them behind a few words ("Event",
 * "Condition") instead of in one long row.
 */
import { ChevronDown, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import type { ComponentType, DragEvent, ReactNode } from 'react'
import type { StepTone } from '@/lib/steps/step-look'
import { isStandalone } from '@/lib/platform'

export type PaletteItem = {
  type: string
  label: string
  icon: ComponentType<{ className?: string; strokeWidth?: number }>
  tone: StepTone
  /** The word it sits behind. Without one it is a button of its own. */
  group?: string
  /** What it needs, when not every venue can run it. */
  note?: ReactNode
}

const DATA_KEY = 'application/x-pairlens-step'
// WebKit hands over no data while a drag is under way.
let dragged: string | null = null

/** The step that was just dropped, once. */
export function takeDraggedStep(event: DragEvent): string | null {
  const type = event.dataTransfer.getData(DATA_KEY) || dragged
  dragged = null
  return type
}

const BUTTON =
  'flex h-9 shrink-0 cursor-pointer items-center gap-[7px] rounded-chip px-[11px] text-[12.5px] font-semibold whitespace-nowrap outline-hidden transition-[background-color,translate] duration-150 hover:bg-key focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5 data-popup-open:bg-key @max-[820px]/canvas:px-2.5'

const TINT: Partial<Record<StepTone, string>> = {
  gain: 'text-up',
  loss: 'text-down',
}

export function FlowPalette({
  items,
  onAdd,
}: {
  items: Array<PaletteItem>
  onAdd: (type: string) => void
}) {
  const { t } = useTranslation()
  const loose = items.filter((item) => !item.group)
  const groups = [...new Set(items.flatMap((item) => item.group ?? []))]
  const only = loose.length === 0
  // Dragging out of the page is the web's; the desktop app uses it for files.
  const draggable = !isStandalone

  return (
    <div
      role="toolbar"
      aria-label={t('flow.addStep')}
      className="absolute bottom-3.5 left-1/2 z-10 flex max-w-[calc(100%-20px)] -translate-x-1/2 gap-1 overflow-x-auto rounded-[14px] bg-float p-[5px] [scrollbar-width:none]"
    >
      {loose.map((item) => (
        <Tooltip key={item.type}>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={t('flow.addNamed', { step: item.label })}
                draggable={draggable}
                onDragStart={(event) => {
                  dragged = item.type
                  event.dataTransfer.setData(DATA_KEY, item.type)
                  event.dataTransfer.effectAllowed = 'move'
                }}
                onClick={() => onAdd(item.type)}
                className={BUTTON}
              />
            }
          >
            <item.icon
              className={cn('size-4', TINT[item.tone])}
              strokeWidth={2.25}
            />
            <span className="@max-[820px]/canvas:hidden">{item.label}</span>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-72">
            <p>{t('flow.addNamed', { step: item.label })}</p>
            {item.note}
          </TooltipContent>
        </Tooltip>
      ))}
      {groups.map((group) => (
        <DropdownMenu key={group}>
          <DropdownMenuTrigger
            render={<button type="button" className={BUTTON} />}
          >
            {only ? <Plus className="size-4" strokeWidth={2.5} /> : null}
            {group}
            {only ? null : (
              <ChevronDown className="size-3.5" strokeWidth={2.5} />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="center" sideOffset={10}>
            {items
              .filter((item) => item.group === group)
              .map((item) => (
                <DropdownMenuItem
                  key={item.type}
                  onClick={() => onAdd(item.type)}
                >
                  <item.icon
                    className={cn('size-4', TINT[item.tone])}
                    strokeWidth={2.25}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span>{item.label}</span>
                    {item.note ? (
                      <span className="max-w-72 text-xs text-pretty text-muted-foreground">
                        {item.note}
                      </span>
                    ) : null}
                  </span>
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ))}
    </div>
  )
}
