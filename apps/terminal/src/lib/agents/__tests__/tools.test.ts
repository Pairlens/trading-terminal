// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'
import { z } from 'zod'

import { connectAgent, letTradeAlone } from '../connected'
import { NOT_OFFERED, PERMITS, permitOf, toolsFor } from '../permits'
import { agentInstructions, callAgentTool, listAgentTools } from '../tools'
import type { AgentHost } from '../tools'
import type { ConnectedAgent } from '../connected'
import type { Permit } from '../permits'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import type { AssistantAction } from '@/lib/assistant-core/types'
import type { OrderMode, StandingOk } from '@/lib/orders/standing-ok'
import type { ExchangeCredential } from '@/stores/credentials-store'
import type { OrderEvent } from '@/stores/order-events-store'
import { putScreenshot } from '@/lib/assistant-core/screenshot-store'
import { AssistantSurfaceRegistry } from '@/lib/assistant-core/surface-registry'
import { buildAssistantToolSet } from '@/lib/assistant-core/tools'
import { agentOrder, sendAgentOrder } from '@/lib/agents/orders'
import { LEGAL_ACK_KEY, LEGAL_VERSION } from '@/lib/onboarding-state'
import { okFor } from '@/lib/orders/standing-ok'
import { COUNTRY_KEY } from '@/lib/region-settings'
import { setLockEnabled } from '@/lib/security/lock-config'
import { lockNow, unlockNow } from '@/lib/security/lock-store'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'
import { useAgentOrdersStore } from '@/stores/agent-orders-store'
import { useCredentialsStore } from '@/stores/credentials-store'
import { upsertOrderEvent } from '@/stores/order-events-store'
import { useTradeConsentStore } from '@/stores/trade-consent-store'

installBrowserGlobals()

const EVERYTHING = [...PERMITS]

const beforeYouTrade = () => {
  localStorage.setItem(COUNTRY_KEY, 'ES')
  localStorage.setItem(
    LEGAL_ACK_KEY,
    JSON.stringify({ version: LEGAL_VERSION, at: '2026-12-28T00:00:00Z' }),
  )
}

let made = 0
const agent = (
  may: ReadonlyArray<Permit>,
  alone: Array<StandingOk> = [],
): ConnectedAgent => ({
  // One each, because calls are counted per agent.
  id: `agent-${++made}`,
  name: 'Claude Code',
  app: 'claude-code',
  hash: '0'.repeat(64),
  may: PERMITS.filter((permit) => permit === 'look' || may.includes(permit)),
  alone,
  since: 0,
})

const allowed = (mode: OrderMode, market = 'okx'): StandingOk => ({
  ...okFor(mode, market),
  lasts: 'always',
  until: null,
  run: null,
  evenAfterWeb: true,
})

type Chart = {
  market: string
  pair: string
  timeframe: string
  candles?: number
}

function terminal(chart: Chart | null = null) {
  const registry = new AssistantSurfaceRegistry()
  const performed: Array<[string, unknown]> = []
  const deps = {
    pluginManager: { getPlugins: () => [], getInstalled: () => [] },
    getMarketData: () => ({ availableMarkets: [{ marketId: 'okx' }] }),
    getChart: () =>
      chart && {
        ...chart,
        chartRef: { current: { data: () => Array(chart.candles ?? 300) } },
      },
    getWorkbench: () => null,
    getFocus: () => registry.getFocus() ?? {},
    navigate: () => {},
    registry,
  } as unknown as AssistantDeps
  const sent: Array<unknown> = []
  const host: AgentHost = {
    deps,
    trade: {
      placeOrder: (order, mode) => {
        sent.push([mode, order.market, order.side, order.size])
        return Promise.resolve({ success: true, orderId: '88' })
      },
      cancelOrder: ({ orderId }) => {
        sent.push(['cancel', orderId])
        return Promise.resolve({ success: true })
      },
    },
    perform: (tool, input, toolCallId) => {
      performed.push([tool, input])
      if (tool === 'take_screenshot') {
        putScreenshot(toolCallId, 'data:image/png;base64,QUJD')
      }
    },
  }
  const publish = (actions: Array<AssistantAction>) =>
    registry.register({ id: 'board', getActions: () => actions })
  return { host, performed, publish, registry, sent }
}

const action = (
  name: string,
  extra: Partial<AssistantAction> = {},
): AssistantAction => ({
  name,
  description: `Does ${name}`,
  inputSchema: z.object({ pane: z.string() }),
  execute: (args) => ({ did: name, args }),
  ...extra,
})

async function call(
  who: ConnectedAgent,
  host: AgentHost,
  name: string,
  input: unknown = {},
) {
  const result = await callAgentTool(who, name, input, host)
  const first = result?.content[0]
  const words = first?.type === 'text' ? first.text : ''
  return {
    refused: result === null,
    isError: result?.isError === true,
    words,
    read: (): Record<string, unknown> => JSON.parse(words),
  }
}

describe('who gets which tool', () => {
  test('every tool of the assistant is filed once', () => {
    const all = Object.keys(buildAssistantToolSet(terminal().host.deps))
    const unfiled = all.filter(
      (name) => !permitOf(name) && !(name in NOT_OFFERED),
    )
    // A tool of the assistant is not one of a stranger's until somebody says
    // so in permits.ts, or says there why not.
    expect(unfiled).toEqual([])

    const offered = toolsFor(EVERYTHING)
    expect(new Set(offered).size).toBe(offered.length)
    expect(offered.filter((name) => name in NOT_OFFERED)).toEqual([])
    const ours = ['use_screen_action', 'check_order']
    expect(
      [...offered, ...Object.keys(NOT_OFFERED)].filter(
        (name) => !all.includes(name) && !ours.includes(name),
      ),
    ).toEqual([])
  })

  test('an agent with everything is offered every tool there is', async () => {
    const list = await listAgentTools(agent(EVERYTHING), terminal().host)
    expect(list.map((tool) => tool.name)).toEqual(toolsFor(EVERYTHING))
    for (const { name, description, inputSchema } of list) {
      expect([name, inputSchema.type]).toEqual([name, 'object'])
      expect(description).not.toContain('highlight_ui')
      expect(description).not.toMatch(/ask_user|#show|in the chat/)
    }
  })

  test('what is not switched on is not there', async () => {
    const { host } = terminal()
    const looks = agent(['look'])
    const names = (await listAgentTools(looks, host)).map((tool) => tool.name)
    expect(names).toContain('get_candles')
    for (const name of ['get_portfolio', 'place_order', 'create_bot']) {
      expect(names).not.toContain(name)
      expect((await call(looks, host, name)).refused).toBe(true)
    }
    for (const name of [...Object.keys(NOT_OFFERED), 'constructor', 'arm']) {
      expect((await call(agent(EVERYTHING), host, name)).refused).toBe(true)
    }
  })

  test('what only reads says so', async () => {
    const list = await listAgentTools(agent(EVERYTHING), terminal().host)
    const readOnly = (name: string) =>
      list.find((tool) => tool.name === name)?.annotations?.readOnlyHint
    expect(readOnly('get_candles')).toBe(true)
    expect(readOnly('get_portfolio')).toBe(true)
    expect(readOnly('check_order')).toBe(true)
    expect(readOnly('place_order')).toBe(false)
    expect(readOnly('add_indicator')).toBe(false)
  })

  test('the instructions fit in what Claude Code keeps', () => {
    beforeYouTrade()
    const busy = agent(EVERYTHING, [
      allowed('paper'),
      ...['okx', 'kraken', 'binance-futures', 'coinbase'].map((market) =>
        allowed('live', market),
      ),
    ])
    const words = agentInstructions(busy)
    expect(words).toContain('live on binance-futures (until the user takes')
    expect(words.length).toBeLessThan(2048)
    expect(agentInstructions(agent(['look']))).toContain('cannot place orders')
    // It keeps what it was allowed, for when it may place orders again.
    expect(agentInstructions(agent(['look'], [allowed('live')]))).toContain(
      'cannot place orders',
    )
  })
})

describe('a call', () => {
  test('with the wrong input says what is wrong', async () => {
    const { host, performed } = terminal({
      market: 'okx',
      pair: 'BTC-USDT',
      timeframe: '1h',
    })
    const answer = await call(agent(['screen']), host, 'draw_horizontal_line', {
      price: 'high',
    })
    expect(answer.isError).toBe(true)
    expect(answer.words).toContain('price')
    expect(performed).toEqual([])
  })

  test('draws on the chart that is there', async () => {
    const { host, performed } = terminal({
      market: 'okx',
      pair: 'BTC-USDT',
      timeframe: '1h',
    })
    const answer = await call(agent(['screen']), host, 'draw_horizontal_line', {
      price: 60000,
    })
    expect(answer.isError).toBe(false)
    expect(performed).toEqual([['draw_horizontal_line', { price: 60000 }]])
  })

  test('says that there is no chart instead of drawing on nothing', async () => {
    const { host, performed } = terminal()
    for (const name of ['fit_content', 'take_screenshot']) {
      const answer = await call(agent(['screen']), host, name)
      expect(answer.isError).toBe(true)
      expect(answer.words).toContain('open_instrument')
    }
    expect(performed).toEqual([])
  })

  test('hands over the picture it took', async () => {
    const { host } = terminal({
      market: 'okx',
      pair: 'BTC-USDT',
      timeframe: '1h',
    })
    const shot = await callAgentTool(
      agent(['look']),
      'take_screenshot',
      {},
      host,
    )
    expect(shot).toEqual({
      content: [{ type: 'image', data: 'QUJD', mimeType: 'image/png' }],
    })
  })

  test('takes the picture once the candles are there', async () => {
    const chart = {
      market: 'okx',
      pair: 'BTC-USDT',
      timeframe: '1h',
      candles: 0,
    }
    const { host, performed } = terminal(chart)
    const shot = callAgentTool(agent(['look']), 'take_screenshot', {}, host)
    await Bun.sleep(100)
    expect(performed).toEqual([])
    chart.candles = 300
    expect((await shot)?.content).toHaveLength(1)
  })

  test('waits until the board it opened is there', async () => {
    const chart = { market: 'okx', pair: 'BTC-USDT', timeframe: '1h' }
    const { host } = terminal(chart)
    setTimeout(() => (chart.pair = 'ETH-USDT'), 150)
    const answer = await call(agent(['screen']), host, 'open_instrument', {
      assetClass: 'spot',
      venue: 'okx',
      id: 'ETH-USDT',
    })
    expect(chart.pair).toBe('ETH-USDT')
    expect(answer.read().instrument).toBe('ETH-USDT')
    // How our own assistant writes about it is no use to anybody else.
    expect(answer.words).not.toContain('#show')
  })

  test('is refused while the terminal is locked', async () => {
    const { host } = terminal()
    setLockEnabled(true)
    lockNow('manual')
    try {
      const answer = await call(agent(['look']), host, 'get_screen')
      expect(answer.isError).toBe(true)
      expect(answer.words).toContain('locked')
    } finally {
      unlockNow()
      setLockEnabled(false)
    }
  })

  test('is refused after 120 in a minute, for that agent alone', async () => {
    const { host } = terminal()
    const busy = agent(['look'])
    for (let i = 0; i < 120; i++) await call(busy, host, 'get_screen')
    expect((await call(busy, host, 'get_screen')).isError).toBe(true)
    expect((await call(agent(['look']), host, 'get_screen')).isError).toBe(
      false,
    )
  })
})

describe('the screen', () => {
  test('lists what an agent may do there, and how', async () => {
    const { host, publish } = terminal()
    publish([
      action('add_pane'),
      action('read_web_page'),
      action('delete_workspace', { needsApproval: true }),
      action('remove_pane', { needsApproval: true }),
    ])
    const actions = (await call(agent(['screen']), host, 'get_screen')).read()
      .actions
    expect(actions).toEqual([
      {
        name: 'add_pane',
        description: 'Does add_pane',
        input: expect.objectContaining({ required: ['pane'] }),
      },
    ])
    expect(
      (await call(agent(['look']), host, 'get_screen')).read().actions,
    ).toEqual([])
  })

  test('runs one of them, and none of the others', async () => {
    const { host, publish } = terminal()
    publish([action('add_pane'), action('read_web_page')])
    const who = agent(['screen'])
    const use = (name: string, input: unknown) =>
      call(who, host, 'use_screen_action', { action: name, input })

    expect((await use('add_pane', { pane: 'chart' })).read()).toEqual({
      did: 'add_pane',
      args: { pane: 'chart' },
    })
    expect((await use('add_pane', {})).words).toContain('pane')
    const page = await use('read_web_page', { pane: 'web' })
    expect(page.isError).toBe(true)
    expect(page.read().available).toEqual(['add_pane'])
  })

  test('says what a bot holds only to who may see bots', async () => {
    const { host, registry } = terminal()
    registry.register({
      id: 'page:bots',
      getContext: () => ({ summary: 'A bot', detail: { realizedPnl: 12 } }),
    })
    const seen = async (may: ReadonlyArray<Permit>) =>
      (await call(agent(may), host, 'get_screen')).words
    expect(await seen(['look'])).not.toContain('realizedPnl')
    expect(await seen(['build'])).toContain('realizedPnl')
  })
})

describe('an order', () => {
  const account = {
    id: 'okx-paper',
    market: 'okx',
    mode: 'paper',
  } as ExchangeCredential
  const buy = {
    market: 'okx',
    pair: 'BTC-USDT',
    side: 'buy',
    type: 'market',
    size: 0.01,
  }

  beforeEach(() => {
    beforeYouTrade()
    useAgentOrdersStore.setState({ orders: [] })
    useCredentialsStore.setState({ credentials: [account] })
  })

  const waiting = async () => {
    for (let i = 0; i < 50; i++) {
      const open = useAgentOrdersStore
        .getState()
        .orders.find((order) => order.state === 'waiting')
      if (open) return open
      await new Promise((done) => setTimeout(done, 5))
    }
    throw new Error('Nobody was asked.')
  }

  test('with a stop loss it cannot take is not asked for without it', async () => {
    const answer = await call(
      agent(['orders']),
      terminal().host,
      'place_order',
      {
        ...buy,
        stopLoss: 55,
      },
    )
    expect(answer.isError).toBe(true)
    expect(answer.words).toContain('does not take stopLoss')
    expect(useAgentOrdersStore.getState().orders).toEqual([])
  })

  test('waits for the person, and the answer is theirs', async () => {
    const answer = call(agent(['orders']), terminal().host, 'place_order', buy)
    const asked = await waiting()
    expect(asked.ask).toMatchObject({ kind: 'place', order: { size: 0.01 } })
    await sendAgentOrder(asked.id, 'paper', async () => ({
      success: true,
      orderId: '77',
    }))
    expect((await answer).read()).toMatchObject({
      status: 'placed',
      mode: 'paper',
      orderId: '77',
    })
  })

  test('waits when only the assistant need not ask, and goes when the agent hangs up', async () => {
    useTradeConsentStore.setState({ oks: [allowed('paper'), allowed('live')] })
    try {
      const control = new AbortController()
      const who = agent(['orders'])
      const { host, sent } = terminal()
      const answer = callAgentTool(
        who,
        'place_order',
        { ...buy, account: 'paper' },
        host,
        control.signal,
      )
      const { id } = await waiting()
      expect(agentOrder(who.id, id)?.state).toBe('waiting')
      control.abort()
      await answer
      expect(agentOrder(who.id, id)?.state).toBe('withdrawn')
      expect(sent).toEqual([])
    } finally {
      useTradeConsentStore.setState({ oks: [] })
    }
  })

  test('is not asked for without an account to take it', async () => {
    useCredentialsStore.setState({ credentials: [] })
    const answer = await call(
      agent(['orders']),
      terminal().host,
      'place_order',
      buy,
    )
    expect(answer.isError).toBe(true)
    expect(answer.words).toContain('no account')
    expect(useAgentOrdersStore.getState().orders).toEqual([])
  })

  test('needs an instrument that somebody named', async () => {
    const answer = await call(
      agent(['orders']),
      terminal().host,
      'place_order',
      { side: 'buy', size: 1 },
    )
    expect(answer.isError).toBe(true)
    expect(useAgentOrdersStore.getState().orders).toEqual([])
  })

  describe('from an agent that need not ask', () => {
    const real = { ...account, id: 'real', mode: 'live' } as ExchangeCredential
    /** Until there is a card, then nobody answers it. */
    const askedAbout = async (
      who: ConnectedAgent,
      input: Record<string, unknown>,
      tool = 'place_order',
    ) => {
      const { host, sent } = terminal()
      const control = new AbortController()
      const answer = callAgentTool(who, tool, input, host, control.signal)
      const card = await waiting()
      expect(sent).toEqual([])
      expect(card.shown).toBe(true)
      control.abort()
      const said = (await answer)?.content[0]
      return said?.type === 'text' ? said.text : ''
    }

    beforeEach(() =>
      useCredentialsStore.setState({ credentials: [account, real] }),
    )

    test('leaves at once, on the account it names', async () => {
      const { host, sent } = terminal()
      const who = agent(['orders'], [allowed('live')])
      const answer = await call(who, host, 'place_order', {
        ...buy,
        account: 'live',
      })
      expect(sent).toEqual([['live', 'okx', 'buy', 0.01]])
      expect(answer.read()).toMatchObject({
        status: 'placed',
        mode: 'live',
        orderId: '88',
      })
      expect(answer.words).toContain('without a tap')
      const [order] = useAgentOrdersStore.getState().orders
      expect(order).toMatchObject({ allowed: 'always', shown: false })
    })

    test('waits for everything else', async () => {
      const live = [allowed('live')]
      await askedAbout(agent(['orders'], live), { ...buy, account: 'paper' })
      await askedAbout(agent(['orders'], [allowed('paper')]), {
        ...buy,
        account: 'live',
      })
      await askedAbout(agent(['orders'], [allowed('live', 'kraken')]), {
        ...buy,
        account: 'live',
      })
      await askedAbout(
        agent(['orders'], [{ ...allowed('live'), lasts: 'today', until: 1 }]),
        { ...buy, account: 'live' },
      )
    })

    test('waits when it does not say which account, and hears why', async () => {
      const words = await askedAbout(agent(['orders'], [allowed('live')]), buy)
      expect(words).toContain('did not say which account')
    })

    test('hears what they allowed on the card it waited for', async () => {
      const { host, sent } = terminal()
      const { name, app, hash } = agent([])
      const who = connectAgent({ name, app, hash }, EVERYTHING)
      const answer = callAgentTool(who, 'place_order', buy, host)
      const card = await waiting()
      letTradeAlone(who.id, allowed('live'))
      await sendAgentOrder(card.id, 'live', () =>
        host.trade.placeOrder(buy as never, 'live'),
      )
      const said = (await answer)?.content[0]
      expect(sent).toHaveLength(1)
      expect(said?.type === 'text' ? JSON.parse(said.text) : {}).toMatchObject({
        status: 'placed',
        ordersWithoutAsking: [{ accounts: 'live on okx' }],
      })
    })

    test('waits for somebody who has not finished "Before you trade"', async () => {
      localStorage.removeItem(LEGAL_ACK_KEY)
      const who = agent(['orders'], [allowed('live')])
      expect(agentInstructions(who)).not.toContain('Without asking you may')
      const words = await askedAbout(who, { ...buy, account: 'live' })
      expect(words).toContain('Before you trade')
    })

    test('is not asked for on an account that is not there', async () => {
      useCredentialsStore.setState({ credentials: [account] })
      const { host, sent } = terminal()
      const who = agent(['orders'], [allowed('live')])
      const answer = await call(who, host, 'place_order', {
        ...buy,
        account: 'live',
      })
      expect(answer.isError).toBe(true)
      expect(answer.words).toContain('no live account')
      expect(sent).toEqual([])
    })

    test('is taken back like it was placed', async () => {
      const resting = { orderId: '5', market: 'okx', pair: 'BTC-USDT' }
      upsertOrderEvent({ ...resting, mode: 'live' } as OrderEvent)
      const { host, sent } = terminal()
      const who = agent(['orders'], [allowed('live')])
      const answer = await call(who, host, 'cancel_order', resting)
      expect(sent).toEqual([['cancel', '5']])
      expect(answer.read().status).toBe('cancelled')

      // Nobody here knows this one, or it is on paper.
      await askedAbout(who, { ...resting, orderId: '6' }, 'cancel_order')
      upsertOrderEvent({
        ...resting,
        orderId: '7',
        mode: 'paper',
      } as OrderEvent)
      await askedAbout(who, { ...resting, orderId: '7' }, 'cancel_order')
    })

    test('reads what it may do, and not what the assistant may', async () => {
      useTradeConsentStore.setState({ oks: [allowed('live', 'kraken')] })
      const { host } = terminal()
      const may: Array<Permit> = ['accounts', 'orders']
      const read = async (who: ConnectedAgent) =>
        (await call(who, host, 'get_account_settings')).read()
      const settings = await read(agent(may, [allowed('live')]))
      expect(settings.ordersWithoutAsking).toEqual([
        { accounts: 'live on okx', until: 'the user takes it back' },
      ])
      expect(settings).not.toHaveProperty('autoApproval')
      expect((await read(agent(may))).ordersWithoutAsking).toEqual([])
      useTradeConsentStore.setState({ oks: [] })
    })
  })
})
