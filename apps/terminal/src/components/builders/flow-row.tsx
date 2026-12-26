// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A flow in the list: its name, and a menu for the rest. What is in it is on
 * the canvas next to it, so the list does not try to say it again.
 */
import { MoreHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import type { ReactNode } from 'react'

export function FlowRow({
  name,
  selected,
  onSelect,
  children,
}: {
  name: string
  selected: boolean
  onSelect: () => void
  /** The items of its menu. */
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        'group/flow relative shrink-0 rounded-xl transition-colors',
        selected
          ? 'bg-(--section) text-ink'
          : 'bg-well hover:bg-raised has-data-popup-open:bg-raised',
      )}
    >
      <button
        type="button"
        aria-current={selected || undefined}
        onClick={onSelect}
        className="block w-full cursor-pointer rounded-xl py-3 pr-8 pl-[13px] text-left font-display text-[15.5px] leading-[1.15] font-semibold tracking-[-0.03em] wrap-anywhere text-balance outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      >
        {name}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={t('flow.actionsFor', { name })}
              className="absolute top-2 right-2 inline-flex size-6 cursor-pointer items-center justify-center rounded-md opacity-0 outline-hidden transition-opacity group-hover/flow:opacity-100 hover:bg-current/15 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-current data-popup-open:opacity-100"
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">{children}</DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
