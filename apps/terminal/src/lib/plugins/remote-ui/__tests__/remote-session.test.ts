// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { REMOTE_UI_LIMITS } from '@pairlens/plugin-ui/schema'
import { RemotePanelSession } from '../remote-session'
import type {
  RemoteIntent,
  RemotePanelContext,
} from '@pairlens/plugin-ui/schema'

import type {
  SandboxRemoteUi,
  SandboxUiFault,
} from '../../sandbox/sandboxed-plugin'

const context: RemotePanelContext = {
  pair: null,
  theme: 'dark',
  locale: 'en',
  config: {},
}

function fakeUi() {
  let onMessage: (m: unknown) => void = () => {}
  let onFault: (f: SandboxUiFault) => void = () => {}
  const invoked: Array<{ id: string; args: Array<unknown> }> = []
  let unmounted = 0
  const ui: SandboxRemoteUi = {
    panels: ['p'],
    hardened: true,
    mount: (_panelId, _ctx, handlers) => {
      onMessage = handlers.onMessage
      onFault = handlers.onFault
      return {
        setContext: () => {},
        invoke: (id, args) => invoked.push({ id, args }),
        unmount: () => {
          unmounted++
        },
      }
    },
  }
  return {
    ui,
    send: (m: unknown) => onMessage(m),
    fault: (f: SandboxUiFault) => onFault(f),
    invoked,
    unmounted: () => unmounted,
  }
}

const textInsert = (id: string) => ({
  kind: 'mutate',
  records: [[0, '~', { id, type: 3, data: id }, 0]],
})

function setup() {
  let clock = 0
  const intents: Array<RemoteIntent> = []
  const fake = fakeUi()
  const session = new RemotePanelSession({
    ui: fake.ui,
    panelId: 'p',
    context,
    onIntent: (i) => intents.push(i),
    now: () => clock,
  })
  session.start()
  return {
    session,
    fake,
    intents,
    advance: (ms: number) => {
      clock += ms
    },
  }
}

describe('RemotePanelSession', () => {
  test('first valid commit makes the panel ready', () => {
    const { session, fake } = setup()
    expect(session.getSnapshot().status.state).toBe('loading')
    fake.send(textInsert('a'))
    expect(session.getSnapshot().status.state).toBe('ready')
    expect(session.getSnapshot().tree.size).toBe(1)
  })

  test('an invalid record faults and unmounts the panel', () => {
    const { session, fake } = setup()
    fake.send({
      kind: 'mutate',
      records: [[0, '~', { id: 'x', type: 1, element: 'div' }, 0]],
    })
    const status = session.getSnapshot().status
    expect(status.state === 'faulted' && status.reason).toBe('invalid')
    expect(fake.unmounted()).toBe(1)
  })

  test('commit flood past the burst faults as too busy', () => {
    const { session, fake } = setup()
    for (let i = 0; i <= REMOTE_UI_LIMITS.commitBurst; i++) {
      fake.send(textInsert(`n${i}`))
    }
    const status = session.getSnapshot().status
    expect(status.state === 'faulted' && status.reason).toBe('too-busy')
  })

  test('commits within the sustained rate are fine', () => {
    const { session, fake, advance } = setup()
    for (let i = 0; i < REMOTE_UI_LIMITS.commitBurst * 3; i++) {
      advance(1000 / REMOTE_UI_LIMITS.commitsPerSecond)
      fake.send(textInsert(`n${i}`))
    }
    expect(session.getSnapshot().status.state).toBe('ready')
  })

  test('an oversized commit faults as too large', () => {
    const { session, fake } = setup()
    fake.send({
      kind: 'mutate',
      records: [
        [
          0,
          '~',
          {
            id: 'a',
            type: 3,
            data: 'x'.repeat(REMOTE_UI_LIMITS.maxCommitBytes),
          },
          0,
        ],
      ],
    })
    const status = session.getSnapshot().status
    expect(status.state === 'faulted' && status.reason).toBe('too-large')
  })

  test('intents need a recent press, and one press buys one intent', () => {
    const { session, fake, intents, advance } = setup()
    const open = {
      kind: 'intent',
      intent: { type: 'open-pair', pair: 'BTC-USDT' },
    }
    fake.send(open)
    expect(intents).toHaveLength(0)

    session.invoke('1:handlePress', [])
    fake.send(open)
    fake.send(open)
    expect(intents).toHaveLength(1)

    session.invoke('1:handlePress', [])
    advance(REMOTE_UI_LIMITS.intentGestureWindowMs + 1)
    fake.send(open)
    expect(intents).toHaveLength(1)
  })

  test('intents are capped per minute', () => {
    const { session, fake, intents, advance } = setup()
    const open = {
      kind: 'intent',
      intent: { type: 'open-pair', pair: 'BTC-USDT' },
    }
    for (let i = 0; i < REMOTE_UI_LIMITS.maxIntentsPerMinute + 5; i++) {
      session.invoke('1:handlePress', [])
      fake.send(open)
      advance(100)
    }
    expect(intents).toHaveLength(REMOTE_UI_LIMITS.maxIntentsPerMinute)
  })

  test('callback args are reduced to primitives before they reach the plugin', () => {
    const { session, fake } = setup()
    session.invoke('1:handleChange', ['ok', { nested: true }])
    expect(fake.invoked).toEqual([{ id: '1:handleChange', args: ['ok', null] }])
  })

  test('an unresponsive worker faults the panel and retry remounts', () => {
    const { session, fake } = setup()
    fake.fault({ kind: 'unresponsive', message: 'stuck' })
    const status = session.getSnapshot().status
    expect(status.state === 'faulted' && status.reason).toBe('unresponsive')
    session.retry()
    expect(session.getSnapshot().status.state).toBe('loading')
  })
})
