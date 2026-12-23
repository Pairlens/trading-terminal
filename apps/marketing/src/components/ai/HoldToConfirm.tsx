// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The order the assistant hands over, with the button that has to be held. It
// works like the one in the terminal, and sends nothing.
import { cx } from '@pairlens/design-system/classes'
import { useEffect, useState } from 'react'
import { money, study } from '@/lib/market'

const HOLD_MS = 900
const SIZE = 0.5

const { close, stop } = study('SOL')
const PRICE = money('SOL', close)
const STOP = money('SOL', stop)
const dollars = (value: number) => `$${value.toFixed(2)}`

type Hold = 'idle' | 'holding' | 'done'
const LABEL: Record<Hold, string> = {
  idle: 'Hold to confirm',
  holding: 'Keep holding',
  done: 'Confirmed by you',
}

export default function HoldToConfirm() {
  const [account, setAccount] = useState<'paper' | 'live'>('paper')
  const [hold, setHold] = useState<Hold>('idle')

  useEffect(() => {
    if (hold !== 'holding') return
    const timer = setTimeout(() => setHold('done'), HOLD_MS)
    return () => clearTimeout(timer)
  }, [hold])

  const press = () => setHold((was) => (was === 'idle' ? 'holding' : was))
  const lift = () => setHold((was) => (was === 'holding' ? 'idle' : was))

  const note = () => {
    if (hold === 'done') return 'This is a demo, so nothing was sent.'
    return account === 'live'
      ? 'Live needs an exchange account you connected yourself.'
      : 'Let go early and nothing happens.'
  }

  return (
    <div className="ai-chat">
      <p className="ai-chat-asked">Buy half a SOL at {PRICE} with a stop</p>
      <p className="ai-chat-said">
        Here is the order. The stop sits at {STOP}, under the lowest price of
        the last two days. If it is hit you lose about{' '}
        {dollars((close - stop) * SIZE)}.
      </p>
      <div className="ai-order">
        <div className="ai-order-head">
          <p>
            <span className="ai-rose">Buy</span> SOL-USDT
          </p>
          <div className="ai-account" role="group" aria-label="Account">
            {(['paper', 'live'] as const).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={account === name}
                onClick={() => {
                  setAccount(name)
                  setHold('idle')
                }}
              >
                {name === 'paper' ? 'Paper' : 'Live'}
              </button>
            ))}
          </div>
        </div>
        <dl className="ai-order-lines">
          <dt>Limit price</dt>
          <dd>{PRICE}</dd>
          <dt>Size</dt>
          <dd>{SIZE} SOL</dd>
          <dt>Stop loss</dt>
          <dd className="ai-fell">{STOP}</dd>
          <dt>Total</dt>
          <dd>{dollars(close * SIZE)}</dd>
        </dl>
        <button
          type="button"
          className={cx('ai-hold', `ai-hold-${hold}`)}
          onPointerDown={press}
          onPointerUp={lift}
          onPointerLeave={lift}
          onPointerCancel={lift}
          onBlur={lift}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.key !== ' ' && event.key !== 'Enter') return
            event.preventDefault()
            press()
          }}
          onKeyUp={lift}
        >
          <span className="ai-hold-fill" aria-hidden="true" />
          <span>{LABEL[hold]}</span>
        </button>
        <p className="ai-order-note" aria-live="polite">
          {note()}
        </p>
      </div>
    </div>
  )
}
