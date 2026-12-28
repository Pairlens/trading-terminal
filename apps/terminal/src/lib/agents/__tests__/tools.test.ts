// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'
import { z } from 'zod'

import { NOT_OFFERED, PERMITS, permitOf, toolsFor } from '../permits'
import { agentInstructions, callAgentTool, listAgentTools } from '../tools'
import type { AgentHost } from '../tools'
import type { ConnectedAgent } from '../connected'
import type { Permit } from '../permits'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import type { AssistantAction } from '@/lib/assistant-core/types'
import type { ExchangeCredential } from '@/stores/credentials-store'
import { putScreenshot } from '@/lib/assistant-core/screenshot-store'
import { AssistantSurfaceRegistry } from '@/lib/assistant-core/surface-registry'
import { buildAssistantToolSet } from '@/lib/assistant-core/tools'
import { agentOrder, sendAgentOrder } from '@/lib/agents/orders'
import { setLockEnabled } from '@/lib/security/lock-config'
import { lockNow, unlockNow } from '@/lib/security/lock-store'
import { useAgentOrdersStore } from '@/stores/agent-orders-store'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useTradeConsentStore } from '@/stores/trade-consent-store'

const EVERYTHING = [...PERMITS]

let made = 0
const agent = (may: ReadonlyArray<Permit>): ConnectedAgent => ({
  // One each, because calls are counted per agent.
  id: `agent-${++made}`,
  name: 'Claude Code',
  app: 'claude-code',
  hash: '0'.repeat(64),
  may: PERMITS.filter((permit) => permit === 'look' || may.includes(permit)),
  since: 0,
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
  const host: AgentHost = {
    deps,
    perform: (tool, input, toolCallId) => {
      performed.push([tool, input])
      if (tool === 'take_screenshot') {
        putScreenshot(toolCallId, 'data:image/png;base64,QUJD')
      }
    },
  }
  const publish = (actions: Array<AssistantAction>) =>
    registry.register({ id: 'board', getActions: () => actions })
  return { host, performed, publish, registry }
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
    expect(agentInstructions(EVERYTHING).length).toBeLessThan(2048)
    expect(agentInstructions(['look'])).toContain('cannot place orders')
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

  test('waits even when nobody has to be asked in the assistant, and goes when the agent hangs up', async () => {
    useTradeConsentStore.setState({ paper: true, liveMarkets: ['okx'] })
    try {
      const control = new AbortController()
      const who = agent(['orders'])
      const answer = callAgentTool(
        who,
        'place_order',
        buy,
        terminal().host,
        control.signal,
      )
      const { id } = await waiting()
      expect(agentOrder(who.id, id)?.state).toBe('waiting')
      control.abort()
      await answer
      expect(agentOrder(who.id, id)?.state).toBe('withdrawn')
    } finally {
      useTradeConsentStore.setState({ paper: false, liveMarkets: [] })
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
})
