// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The five switches an agent has in Pairlens, and what you can ask it with the
// ones that are on. The first time it comes into view it goes from what a new
// agent starts with to one with everything on, until somebody takes over.
import { Switch } from '@pairlens/design-system'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { cx, hue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { FIRST_ON, REACH } from './content'
import type { Reach as Permit } from './content'
import { track } from '@/scripts/analytics-events'
import { useOnScreen } from '@/lib/motion'

const TOTAL = REACH.reduce((sum, { tools }) => sum + tools, 0)
const LATER = REACH.filter(({ id }) => !FIRST_ON.includes(id))
/** What is on from the start comes first, or its bubbles stand with holes
 * between them. */
const ASKS = [...REACH.filter(({ id }) => FIRST_ON.includes(id)), ...LATER]

export default function Reach() {
  const list = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(list)
  const [on, setOn] = useState<ReadonlyArray<Permit['id']>>(FIRST_ON)
  const [touched, setTouched] = useState(false)
  const [turned, setTurned] = useState(0)

  useEffect(() => {
    if (touched || !visible || turned === LATER.length) return
    if (reducedMotion()) return
    const timer = setTimeout(
      () => {
        setOn((was) => [...was, LATER[turned].id])
        setTurned(turned + 1)
      },
      turned === 0 ? 900 : 650,
    )
    return () => clearTimeout(timer)
  }, [touched, visible, turned])

  const count = REACH.reduce(
    (sum, { id, tools }) => sum + (on.includes(id) ? tools : 0),
    0,
  )
  return (
    <div className="agents-reach">
      <div ref={list} className="agents-switches">
        {REACH.map(({ id, name, tools, hue: tint, asks }) => (
          <div key={id}>
            <Switch
              label={name}
              note={id === 'look' ? 'Always on' : `${tools} tools`}
              hue="cyan"
              checked={on.includes(id)}
              disabled={id === 'look'}
              onChange={() => {
                const now = !on.includes(id)
                setTouched(true)
                setOn(now ? [...on, id] : on.filter((it) => it !== id))
                track('agent_switch_tried', { switch: id, on: now })
              }}
            />
            {/* On a phone the list below is a screen away from its switches. */}
            <p
              className={cx(
                'agents-bubble',
                hue(tint),
                on.includes(id) && 'agents-open',
              )}
              aria-hidden={!on.includes(id)}
            >
              {asks[0]}
            </p>
          </div>
        ))}
      </div>
      <div className="agents-asks">
        <p className="agents-count" aria-live={touched ? 'polite' : 'off'}>
          <b>{count}</b> of {TOTAL} tools. <span>You can ask it:</span>
        </p>
        <ul>
          {ASKS.flatMap(({ id, hue: tint, asks }) =>
            asks.map((ask) => (
              <li
                key={ask}
                className={cx(
                  'agents-bubble',
                  hue(tint),
                  on.includes(id) && 'agents-open',
                )}
                aria-hidden={!on.includes(id)}
              >
                {ask}
              </li>
            )),
          )}
        </ul>
      </div>
    </div>
  )
}
