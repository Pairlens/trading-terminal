// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "And how fast is it?", answered by the browser that asks: an hour of messages
// goes through the library, on the clock.
import { Button } from '@pairlens/design-system'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { cx, ground } from '@pairlens/design-system/classes'
import { useCallback, useEffect, useRef, useState } from 'react'
import { runHour } from './runHour'
import { loadRecording } from './useBook'
import type { CSSProperties } from 'react'
import { useOnScreen } from '@/lib/motion'

const seconds = (ms: number) => (ms / 1000).toFixed(2)

export default function Hour() {
  const box = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(box, 0.6)
  const busy = useRef(false)
  const [at, setAt] = useState({ done: 0, ms: 0 })
  const [phase, setPhase] = useState<'ready' | 'running' | 'done'>('ready')
  const [messages, setMessages] = useState(0)

  const run = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setPhase('running')
    setAt({ done: 0, ms: 0 })
    const [{ createExchange }, { okx }, recording] = await Promise.all([
      import('@pairlens/fast-exchange-connectors'),
      import('@pairlens/fast-exchange-connectors/okx'),
      loadRecording(),
    ])
    const hour = await runHour(
      recording,
      (network) => createExchange(okx, { network }),
      (done, ms) => setAt({ done, ms }),
    )
    setMessages(hour.messages)
    setPhase('done')
    busy.current = false
  }, [])

  // By itself once, for whoever does not mind things that move.
  const hasRun = useRef(false)
  useEffect(() => {
    if (!visible || hasRun.current || reducedMotion()) return
    hasRun.current = true
    void run()
  }, [visible, run])

  const { done, ms } = at
  return (
    <div ref={box} className={cx('dark conn-hour', ground('panel'))}>
      <p>An hour of OKX’s order book</p>
      <p className="conn-hour-time">
        <b>{seconds(ms)}</b> s
      </p>
      <div
        className="conn-hour-bar"
        aria-hidden="true"
        style={{ '--done': done } as CSSProperties}
      />
      <p aria-live="polite">
        {phase === 'done'
          ? `${messages.toLocaleString('en-US')} messages, and a whole, sorted book after each of them. Your browser just did it.`
          : phase === 'running'
            ? 'Your browser is doing it right now.'
            : 'Let your own browser read it, as fast as it can.'}
      </p>
      <Button variant="second" onClick={() => void run()}>
        {phase === 'ready' ? 'Read it' : 'Again'}
      </Button>
      <small>
        The hour is 37 recorded seconds, 96 times over. Only the library is on
        the clock.
      </small>
    </div>
  )
}
