// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Four sites that no website may show, and the switch that opens them. It turns
// once by itself when somebody gets here.
import { cx } from '@pairlens/design-system/classes'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useRef, useState } from 'react'
import { REFUSE } from './content'
import type { CSSProperties } from 'react'
import { useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

const PLACES = ['In a website', 'In Pairlens'] as const
/** Long enough to read that the four of them say no. */
const TURN_MS = 1700

export default function WhoRefuses() {
  const list = useRef<HTMLUListElement>(null)
  const visible = useOnScreen(list, 0.7)
  const [open, setOpen] = useState(false)
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (!visible || touched) return
    const timer = setTimeout(() => setOpen(true), reducedMotion() ? 0 : TURN_MS)
    return () => clearTimeout(timer)
  }, [visible, touched])

  return (
    <div className={cx('browser-refuse', open && 'browser-refuse-open')}>
      <div className="pds-chips" role="group" aria-label="Where the sites open">
        {PLACES.map((place, at) => (
          <button
            key={place}
            type="button"
            className="pds-chip"
            aria-pressed={open === (at === 1)}
            onClick={() => {
              setTouched(true)
              setOpen(at === 1)
              track('browser_sites_switched', {
                to: at === 1 ? 'pairlens' : 'website',
              })
            }}
          >
            {place}
          </button>
        ))}
      </div>
      <ul ref={list}>
        {REFUSE.map((site, at) => (
          <li key={site} style={{ '--turn': `${at * 90}ms` } as CSSProperties}>
            <span className="browser-refuse-site">{site}</span>
            <span className="browser-refuse-says">
              {open ? 'Opens' : 'Refuses'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
