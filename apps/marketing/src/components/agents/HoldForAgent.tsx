// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The card an agent's order comes down on, with the button that has to be held,
// and what the agent hears about it. It works like the one in the terminal, in
// the same words, and sends nothing.
import { Button } from '@pairlens/design-system'
import { cx } from '@pairlens/design-system/classes'
import { useEffect, useState } from 'react'
import { HEARD } from './content'
import { track } from '@/scripts/analytics-events'

const HOLD_MS = 900

type State = 'waiting' | 'holding' | 'placed' | 'declined'

export default function HoldForAgent() {
  const [state, setState] = useState<State>('waiting')
  const [account, setAccount] = useState<'live' | 'paper'>('paper')

  useEffect(() => {
    if (state !== 'holding') return
    const timer = setTimeout(() => {
      setState('placed')
      track('agent_order_answered', { answer: 'placed' })
    }, HOLD_MS)
    return () => clearTimeout(timer)
  }, [state])

  const press = () => setState((was) => (was === 'waiting' ? 'holding' : was))
  const lift = () => setState((was) => (was === 'holding' ? 'waiting' : was))
  const over = state === 'placed' || state === 'declined'
  const heard =
    state === 'placed'
      ? HEARD[account]
      : HEARD[state === 'declined' ? 'declined' : 'waiting']

  return (
    <div className="agents-try">
      <div className={cx('agents-card', state === 'declined' && 'agents-gone')}>
        <p className="agents-card-from">
          <img src="/logos/anthropic.webp" alt="" width="34" height="34" />
          {over ? 'Claude Code' : 'Claude Code asks for your OK'}
        </p>
        <div className="agents-card-head">
          <h3>Buy SOL</h3>
          {!over && (
            <div className="ai-account" role="group" aria-label="Account">
              {(['live', 'paper'] as const).map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={account === name}
                  onClick={() => setAccount(name)}
                >
                  {name === 'paper' ? 'Paper' : 'Live'}
                </button>
              ))}
            </div>
          )}
        </div>
        <dl className="agents-card-lines">
          <div>
            <dt>Buy at</dt>
            <dd>57 USDT</dd>
          </div>
          <div>
            <dt>Amount</dt>
            <dd>0.5 SOL</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>28.50 USDT</dd>
          </div>
          <div>
            <dt>Exchange</dt>
            <dd>OKX</dd>
          </div>
        </dl>
        <div className="agents-card-foot">
          {over ? (
            <>
              <p className="agents-card-said">
                {state === 'placed'
                  ? account === 'paper'
                    ? 'Paper order placed'
                    : 'Order placed'
                  : 'You said no'}
              </p>
              <Button
                variant="second"
                size="small"
                onClick={() => setState('waiting')}
              >
                Ask me again
              </Button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="agents-no"
                onClick={() => {
                  setState('declined')
                  track('agent_order_answered', { answer: 'declined' })
                }}
              >
                Dismiss
              </button>
              <button
                type="button"
                className={cx(
                  'ai-hold',
                  'agents-hold',
                  `ai-hold-${state === 'holding' ? 'holding' : 'idle'}`,
                )}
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
                <span>
                  {state === 'holding'
                    ? 'Keep holding'
                    : account === 'paper'
                      ? 'Confirm Paper'
                      : 'Confirm Live'}
                </span>
              </button>
            </>
          )}
        </div>
        <p className="agents-card-note">
          {over
            ? 'This card is an example. Nothing was sent.'
            : 'Press and hold to confirm. Let go early and nothing happens.'}
        </p>
      </div>
      <div className="agents-heard">
        <p>What your agent hears</p>
        <p key={heard.status} aria-live="polite">
          <code>{heard.status}</code>
          {heard.message}
        </p>
      </div>
    </div>
  )
}
