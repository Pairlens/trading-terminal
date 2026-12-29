// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Tooltip } from '@pairlens/ui/components/ui/tooltip'
import type { ReactNode } from 'react'

/**
 * The word over a button of the chart's toolbar. It lies on the buttons of the
 * price header, so the pointer goes through it: held there, it took the press
 * that was meant for the star.
 */
export function ToolbarTooltip({ children }: { children: ReactNode }) {
  return <Tooltip disableHoverablePopup>{children}</Tooltip>
}
