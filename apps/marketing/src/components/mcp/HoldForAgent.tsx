// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The card an agent's order comes down on, with how far it may go, the button
// that has to be held, and what the agent hears about it. It works like the one
// in the terminal, in the same words, and sends nothing. Whoever allows more
// than one order sees the next ones leave by themselves.
import { Button, CheckIcon } from '@pairlens/design-system'
import { cx } from '@pairlens/design-system/classes'
import { useEffect, useState } from 'react'
import { ALLOW, CAREFUL, DECLINED, MEANS, WAITING, placed } from './content'
import type { Account, Lasts } from './content'
import { track } from '@/scripts/analytics-events'

const HOLD_MS = 900
/** What the agent does next, once it may, and how long after the one before. */
const NEXT = ['Sell 0.5 SOL at 62', 'Buy 1 SOL at 55.50']
const NEXT_MS = 1500

type State = 'waiting' | 'holding' | 'placed' | 'declined'

export default function HoldForAgent() {
  const [state, setState] = useState<State>('waiting')
  const [account, setAccount] = useState<Account>('paper')
  const [allows, setAllows] = useState<'once' | Lasts>('once')
  /** Orders that went out by themselves. */
  const [alone, setAlone] = useState(0)

  useEffect(() => {
    if (state !== 'holding') return
    const timer = setTimeout(() => {
      setState('placed')
      track('agent_order_answered', { answer: 'placed', allowed: allows })
    }, HOLD_MS)
    return () => clearTimeout(timer)
  }, [state, allows])

  const goesOn = state === 'placed' && allows !== 'once'
  useEffect(() => {
    if (!goesOn || alone === NEXT.length) return
    const timer = setTimeout(() => setAlone(alone + 1), NEXT_MS)
    return () => clearTimeout(timer)
  }, [goesOn, alone])

  const press = () => setState((was) => (was === 'waiting' ? 'holding' : was))
  const lift = () => setState((was) => (was === 'holding' ? 'waiting' : was))
  const again = () => {
    setState('waiting')
    setAllows('once')
    setAlone(0)
  }
  const over = state === 'placed' || state === 'declined'
  const heard =
    state === 'placed'
      ? placed(account, alone > 0)
      : state === 'declined'
        ? DECLINED
        : WAITING
  const where = `OKX · ${account === 'paper' ? 'Paper' : 'Live'}`

  return (
    <div className="mcp-try">
      <div className="mcp-place">
        <div
          className={cx(
            'mcp-card',
            state === 'declined' && 'mcp-gone',
            goesOn && 'mcp-away',
          )}
          inert={goesOn}
        >
          <p className="mcp-card-from">
            <img src="/logos/anthropic.webp" alt="" width="34" height="34" />
            {over ? 'Claude Code' : 'Claude Code asks for your OK'}
          </p>
          <div className="mcp-card-head">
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
          <dl className="mcp-card-lines">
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
          <div className="mcp-allow">
            <p id="mcp-allow">Allow</p>
            <div role="group" aria-labelledby="mcp-allow">
              {ALLOW.map(({ id, name }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={allows === id}
                  disabled={over}
                  onClick={() => setAllows(id)}
                >
                  {name}
                </button>
              ))}
            </div>
            <p aria-live="polite">
              {allows === 'once'
                ? 'It asks you again for the next one.'
                : `${MEANS[account][allows]} ${account === 'live' ? CAREFUL : ''}`}
            </p>
          </div>
          <div className="mcp-card-foot">
            {over ? (
              <>
                <p className="mcp-card-said">
                  {state === 'declined'
                    ? 'You said no'
                    : account === 'paper'
                      ? 'Paper order placed'
                      : 'Order placed'}
                </p>
                <Button variant="second" size="small" onClick={again}>
                  Ask me again
                </Button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="mcp-no"
                  onClick={() => {
                    setState('declined')
                    track('agent_order_answered', {
                      answer: 'declined',
                      allowed: 'once',
                    })
                  }}
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  className={cx(
                    'ai-hold',
                    'mcp-hold',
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
          <p className="mcp-card-note">
            {over
              ? 'This card is an example. Nothing was sent.'
              : 'Press and hold to confirm. Let go early and nothing happens.'}
          </p>
        </div>
        {goesOn && (
          <div className="mcp-messages">
            <ol aria-live="polite">
              <Message
                title={
                  account === 'paper' ? 'Paper order placed' : 'Order placed'
                }
                order="Buy 0.5 SOL at 57"
                where={where}
              />
              {NEXT.slice(0, alone).map((order) => (
                <Message
                  key={order}
                  title="Claude Code placed an order"
                  order={order}
                  where={where}
                />
              ))}
            </ol>
            <Button onClick={again}>Ask me again</Button>
            <p className="mcp-card-note">
              These orders are examples. Nothing was sent.
            </p>
          </div>
        )}
      </div>
      <div className="mcp-heard">
        <p>What your agent hears</p>
        <p key={heard.message} aria-live="polite">
          <code>{heard.status}</code>
          {heard.message}
        </p>
      </div>
    </div>
  )
}

function Message({
  title,
  order,
  where,
}: {
  title: string
  order: string
  where: string
}) {
  return (
    <li>
      <span>
        <CheckIcon />
      </span>
      <p>
        <b>{title}</b>
        {order} · {where}
      </p>
    </li>
  )
}
