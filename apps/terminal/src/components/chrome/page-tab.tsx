// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { cn } from '@pairlens/ui'
import { HEADER_TAB_ON } from './header-chrome'
import { sectionFill } from './rail-chrome'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ColouredSection } from './rail-chrome'

/**
 * A page's name at the top left, in the page's own colour.
 *
 * The same solid block the rail shows for the section you are on, with the
 * same icon, so the two read as one mark.
 */
export function PageTab({
  section,
  icon: Icon,
  children,
}: {
  section: ColouredSection
  icon: LucideIcon
  children: ReactNode
}) {
  return (
    <h1 className={cn(HEADER_TAB_ON, sectionFill(section))}>
      <Icon className="size-4" strokeWidth={2.25} aria-hidden />
      {children}
    </h1>
  )
}
