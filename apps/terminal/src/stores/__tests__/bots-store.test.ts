// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bots in several windows. One runs them, all can change them, and none may
 * switch one back on that another has just stopped.
 */
import {
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
} from 'bun:test'
import { createBotsStore } from '../bots-store'
import { createBotRunsStore } from '../bot-runs-store'
import type { BotDefinition } from '../bots-store'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const BOTS = 'pairlens:bots'
const RUNS = 'pairlens:bot-runs'

/** Messages between windows take a moment, and are copied. */
function post() {
  const onTheWay: Array<() => void> = []
  return {
    send: (deliver: () => void) => void onTheWay.push(deliver),
    settle: () => {
      for (let i = 0; onTheWay.length > 0; i++) {
        if (i > 50) throw new Error('the windows never stop telling')
        onTheWay.shift()!()
      }
    },
  }
}

const wait = (ms: number) => setSystemTime(new Date(Date.now() + ms))
beforeEach(() => {
  setSystemTime(new Date(Date.UTC(2026, 11, 27, 9)))
  localStorage.removeItem(BOTS)
  localStorage.removeItem(RUNS)
})
afterAll(() => void setSystemTime())

describe('the bots', () => {
  function openWindows(count: number) {
    const { send, settle } = post()
    const windows = Array.from({ length: count }, (_, me) =>
      createBotsStore((bots) => {
        const copy = structuredClone(bots)
        windows.forEach((other, i) => {
          if (i !== me) send(() => other.getState().hear(copy))
        })
      }),
    )
    for (const store of windows) store.getState().load()
    return { windows, settle }
  }

  const make = (store: ReturnType<typeof createBotsStore>, name: string) =>
    store.getState().createBot({
      name,
      scriptId: 'script',
      market: 'okx',
      pair: 'btc-usdt',
      timeframe: '1h',
    })

  /** What a list looks like to the user. */
  const seen = (bots: Array<BotDefinition>) =>
    bots.map(({ name, enabled }) => `${name} ${enabled ? 'on' : 'off'}`)
  const saved = () => JSON.parse(localStorage.getItem(BOTS)!)

  /** Two windows that both show a live and a paper bot, and both run. */
  function twoRunning() {
    const { windows, settle } = openWindows(2)
    const [first, second] = windows
    const paper = make(first, 'paper')
    const live = make(first, 'live')
    first.getState().updateBot(live, { mode: 'live' })
    first.getState().setEnabled(live, true)
    first.getState().setEnabled(paper, true)
    settle()
    wait(1000)
    return { first, second, settle, live, paper }
  }

  /** Every window shows this, and so does the next one that opens. */
  function expectAll(
    stores: Array<ReturnType<typeof createBotsStore>>,
    list: Array<string>,
  ) {
    for (const store of stores)
      expect(seen(store.getState().bots)).toEqual(list)
    expect(seen(saved())).toEqual(list)
  }

  it('leaves a live bot on that another window armed', () => {
    const { first, second } = twoRunning()
    expectAll([first, second], ['live on', 'paper on'])
  })

  it('keeps a bot stopped that was renamed in that instant', () => {
    for (const renamesFirst of [true, false]) {
      localStorage.removeItem(BOTS)
      const { first, second, settle, live } = twoRunning()
      const both = [
        // The runtime stops it, because an order was refused.
        () => first.getState().setEnabled(live, false),
        () => second.getState().updateBot(live, { name: 'renamed' }),
      ]
      for (const change of renamesFirst ? both.reverse() : both) change()
      settle()
      expectAll([first, second], ['renamed off', 'paper on'])
    }
  })

  it('stops all of them, whatever the other window is doing', () => {
    const { first, second, settle, paper } = twoRunning()
    second.getState().stopAll()
    first.getState().updateBot(paper, { timeframe: '4h' })
    settle()
    expectAll([first, second], ['live off', 'paper off'])
    expect(second.getState().bots[1].timeframe).toBe('4h')
  })

  it('does not bring a deleted one back', () => {
    const { first, second, settle, paper, live } = twoRunning()
    second.getState().deleteBot(paper)
    first.getState().setEnabled(paper, false)
    first.getState().setEnabled(live, false)
    settle()
    expectAll([first, second], ['live off'])
  })

  it('off wins when both happen in one millisecond', () => {
    const { first, second, settle, live } = twoRunning()
    first.getState().setEnabled(live, true)
    second.getState().setEnabled(live, false)
    settle()
    expectAll([first, second], ['live off', 'paper on'])
  })

  it('makes live bots wait after a restart, and only then', () => {
    const { live } = twoRunning()
    const [again] = openWindows(1).windows
    again.getState().holdAfterRestart()
    expectAll([again], ['live off', 'paper on'])
    expect(again.getState().bots[0].needsRearm).toBe(true)

    // Armed again. Whatever starts the bots a second time leaves it alone.
    again.getState().setEnabled(live, true)
    again.getState().holdAfterRestart()
    expectAll([again], ['live on', 'paper on'])
    expect(again.getState().bots[0].needsRearm).toBeUndefined()
  })

  it('is stopped by a tab still open on 0.12, which does not say when', () => {
    const { first, second, settle } = twoRunning()
    const old = structuredClone(first.getState().bots).map((bot) => ({
      ...bot,
      enabled: false,
      updatedAt: Date.now(),
    }))
    localStorage.setItem(BOTS, JSON.stringify(old))
    for (const store of [first, second]) store.getState().hear(old)
    settle()
    expectAll([first, second], ['live off', 'paper off'])
  })
})

describe('how the bots are doing', () => {
  function openWindow(others: ReturnType<typeof post>, all: Array<Runs>) {
    const reach = (say: (other: Runs) => void) =>
      others.send(() => all.filter((other) => other !== store).forEach(say))
    const store: Runs = createBotRunsStore({
      tell: (runs) => {
        const copy = structuredClone(runs)
        reach((other) => other.getState().hear(copy))
      },
      ask: (what) => reach((other) => other.getState().answer(what)),
    })
    all.push(store)
    store.getState().load()
    return store
  }
  type Runs = ReturnType<typeof createBotRunsStore>

  /** One window runs a bot with a trailing stop, and a second one opens. */
  function twoWindows() {
    const mail = post()
    const all: Array<Runs> = []
    const first = openWindow(mail, all)
    first.getState().takeOver()
    first.getState().patchRun('trails', { status: 'running' })
    first.getState().patchRun('other', { status: 'running', realizedPnl: 5 })
    const second = openWindow(mail, all)
    mail.settle()
    return { first, second, settle: mail.settle, all }
  }
  const position = (extremePrice: number) => ({
    side: 'long' as const,
    quantity: 1,
    entryPrice: 100,
    entryTs: 1,
    barsHeld: 1,
    extremePrice,
  })

  it('shows a running bot as running in a window that opens later', () => {
    const { second } = twoWindows()
    expect(second.getState().getRun('trails').status).toBe('running')
  })

  it('forgets one bot for another window, and nothing else', () => {
    const { first, second, settle } = twoWindows()
    // The price goes up, and the stop with it. Only this window knows yet.
    first
      .getState()
      .patchRun('trails', { position: position(120) }, { persist: false })
    second.getState().resetRun('other')
    settle()
    for (const store of [first, second]) {
      expect(Object.keys(store.getState().runs)).toEqual(['trails'])
      expect(store.getState().runs.trails.position?.extremePrice).toBe(120)
    }
    expect(Object.keys(JSON.parse(localStorage.getItem(RUNS)!))).toEqual([
      'trails',
    ])
  })

  it('forgets one also when nobody runs the bots', () => {
    twoWindows()
    const alone = openWindow(post(), [])
    alone.getState().resetRun('other')
    const next = openWindow(post(), [])
    expect(Object.keys(next.getState().runs)).toEqual(['trails'])
  })

  it('stops saying that a bot runs when its window is gone', () => {
    const { first, second, settle, all } = twoWindows()
    all.splice(all.indexOf(first), 1)
    second.getState().takeOver()
    settle()
    expect(second.getState().getRun('trails').status).toBe('stopped')
    expect(second.getState().getRun('other').realizedPnl).toBe(5)
    second.getState().patchRun('trails', { status: 'running' })
    expect(second.getState().getRun('trails').status).toBe('running')
  })
})
