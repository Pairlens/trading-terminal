// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What people keep open for each kind of market. Every row is two panels: the
// market has it to itself until the row gets on screen, then it makes room for
// the site.
import { cx, hue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { PAIRS } from './content'
import type { Pair } from './content'
import { useOnScreen } from '@/lib/motion'

function Row({ market, site, logo, text, hue: tint }: Pair) {
  const row = useRef<HTMLLIElement>(null)
  const visible = useOnScreen(row, 0.6)
  // The site comes in once and stays, also for somebody who scrolls back.
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (visible) setOpen(true)
  }, [visible])
  return (
    <li
      ref={row}
      className={cx('browser-pair', hue(tint))}
      data-open={open ? '' : undefined}
    >
      <h3>{market}</h3>
      <div>
        <p className="browser-pair-site">
          <img
            src={`/logos/site-${logo}.svg`}
            alt=""
            width={96}
            height={96}
            decoding="async"
          />
          {site}
        </p>
        <p className="browser-pair-text">{text}</p>
      </div>
    </li>
  )
}

export default function Pairs() {
  return (
    <ul className="browser-pairs">
      {PAIRS.map((pair) => (
        <Row key={pair.site} {...pair} />
      ))}
    </ul>
  )
}
