// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What people keep open for each kind of market: a bar in the colour of the
// market, and a little desk that makes room for the page when it gets on screen.
import { cx, hue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { PAIRS } from './content'
import { PageSketch, PanelSketch } from './sketches'
import type { Pair } from './content'
import { useOnScreen } from '@/lib/motion'

function Bar({ market, opens, text, panel, draws, hue: tint }: Pair) {
  const bar = useRef<HTMLLIElement>(null)
  const visible = useOnScreen(bar, 0.6)
  // The page comes in once and stays, also for somebody who scrolls back.
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (visible) setOpen(true)
  }, [visible])
  return (
    <li
      ref={bar}
      className={cx('browser-pair', hue(tint))}
      data-open={open ? '' : undefined}
    >
      <div>
        <p className="browser-pair-market">{market}</p>
        <h3>{opens}</h3>
        <p className="browser-pair-text">{text}</p>
      </div>
      <div className="browser-little">
        <div>
          <span>{panel}</span>
          <PanelSketch of={draws.panel} />
        </div>
        <div>
          <span>{opens}</span>
          <PageSketch of={draws.page} />
        </div>
      </div>
    </li>
  )
}

export default function Pairs() {
  return (
    <ul className="browser-pairs">
      {PAIRS.map((pair) => (
        <Bar key={pair.opens} {...pair} />
      ))}
    </ul>
  )
}
