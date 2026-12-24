// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// While the demo is the whole window, nothing on the screen says that the page
// goes on. This does, in the bottom right corner. Its ring fills with every bit
// of scrolling, so a hand that starts to scroll sees that something comes of it.
import { ArrowUpIcon } from '@pairlens/design-system'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import type { RefObject } from 'react'
import { track } from '@/scripts/analytics-events'

export function Onward({
  open,
  road,
}: {
  open: boolean
  /** The piece of page the demo has to itself. What comes after it is next. */
  road: RefObject<HTMLElement | null>
}) {
  return (
    <button
      type="button"
      className="charts-onward"
      inert={!open}
      onClick={() => {
        if (!road.current) return
        window.scrollTo({
          top: road.current.getBoundingClientRect().bottom + window.scrollY,
          behavior: reducedMotion() ? 'auto' : 'smooth',
        })
        track('chart_skin_changed', { control: 'window', value: 'scrolled on' })
      }}
    >
      <span>
        <strong>Keep scrolling</strong> Next: 36 looks to try on
      </span>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="21.5" />
        <circle cx="24" cy="24" r="21.5" pathLength="1" />
      </svg>
      <ArrowUpIcon />
    </button>
  )
}
