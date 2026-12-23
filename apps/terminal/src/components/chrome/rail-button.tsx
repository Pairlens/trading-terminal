// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '@pairlens/ui'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import { RAIL_ITEM, RAIL_ITEM_ON, sectionFill } from './rail-chrome'
import type { ComponentProps, ComponentType, ReactNode } from 'react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { RailSection } from './rail-chrome'

import { ShortcutHint } from '@/components/shortcut-hints'

type RailButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  label: string
  icon: ComponentType<{ strokeWidth?: number; 'aria-hidden'?: boolean }>
  /** Present on a destination. What the solid block is painted with. */
  section?: RailSection
  active?: boolean
  /** The class being traded, for the one section that borrows its colour. */
  tradedClass?: InstrumentClass
  /** Display label of the chord, or '' when the user unbound it. */
  shortcut?: string
  /** Something hung off the corner: a count, a one-time dot. */
  badge?: ReactNode
}

/** One mark on the rail, with its name and its keys beside it on hover. */
export function RailButton({
  label,
  icon: Icon,
  section,
  active = false,
  tradedClass,
  shortcut = '',
  badge,
  className,
  ...props
}: RailButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            data-rail-item=""
            data-message-home={section}
            aria-current={active ? 'page' : undefined}
            className={cn(
              active && section
                ? [RAIL_ITEM_ON, sectionFill(section, tradedClass)]
                : RAIL_ITEM,
              className,
            )}
            {...props}
          />
        }
      >
        <Icon strokeWidth={active ? 2.1 : 1.75} aria-hidden />
        <ShortcutHint keys={shortcut} />
        {badge}
      </TooltipTrigger>
      <TooltipContent
        side="right"
        sideOffset={8}
        className="flex items-center gap-2.5"
      >
        {label}
        {shortcut ? <Kbd>{shortcut}</Kbd> : null}
      </TooltipContent>
    </Tooltip>
  )
}
