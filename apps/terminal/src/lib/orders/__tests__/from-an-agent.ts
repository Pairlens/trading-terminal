// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An order an AI from outside asks for, from its call to the answer it reads.
 * The person in the middle always says yes, by the button on the card.
 */
import { account, openAWindow } from './from-the-app'
import type { Mode, Place } from './from-the-app'
import type { ConnectedAgent } from '@/lib/agents/connected'
import type { AgentHost } from '@/lib/agents/tools'
import type { AssistantOrder } from '@/lib/copilot/order-actions'

openAWindow()
const { AssistantSurfaceRegistry } =
  await import('@/lib/assistant-core/surface-registry')
const { callAgentTool } = await import('@/lib/agents/tools')
const { sendAgentOrder } = await import('@/lib/agents/orders')
const { assistantOrderActions } = await import('@/lib/copilot/order-actions')
const { useAgentOrdersStore } = await import('@/stores/agent-orders-store')
const { useCredentialsStore } = await import('@/stores/credentials-store')

const AGENT: ConnectedAgent = {
  id: 'agent',
  name: 'Claude Code',
  app: 'claude-code',
  hash: '0'.repeat(64),
  may: ['look', 'orders'],
  since: 0,
}

/** Answers with why it was refused, or nothing. */
export async function agentBuys(
  placeOrder: Place,
  order: AssistantOrder,
  mode: Mode,
): Promise<string | undefined> {
  const { credentials } = useCredentialsStore.getState()
  useCredentialsStore.setState({
    credentials: (['paper', 'live'] as const).map(
      (each) => ({ ...account(each), market: order.market }) as never,
    ),
  })
  const marketData = () => ({ availableMarkets: [], placeOrder }) as never
  const host = {
    deps: {
      getMarketData: marketData,
      getChart: () => null,
      getWorkbench: () => null,
      getFocus: () => ({}),
      registry: new AssistantSurfaceRegistry(),
    },
    perform: () => {},
  } as unknown as AgentHost

  try {
    let answered = false
    // One for each agent and minute, or the 121st exchange is too many.
    const call = callAgentTool(
      { ...AGENT, id: crypto.randomUUID() },
      'place_order',
      order,
      host,
    ).finally(() => (answered = true))
    const { placeOrder: send } = assistantOrderActions(marketData, 'agent')
    while (!answered) {
      const card = useAgentOrdersStore
        .getState()
        .orders.find(({ state }) => state === 'waiting')
      if (card?.ask.kind === 'place') {
        const asked = card.ask.order
        await sendAgentOrder(card.id, mode, () => send(asked, mode))
      }
      await Promise.resolve()
    }
    const [said] = (await call)?.content ?? []
    if (said?.type !== 'text') return 'no answer'
    const answer = JSON.parse(said.text) as Record<string, string>
    return answer.status === 'placed' && answer.mode === mode
      ? undefined
      : (answer.reason ?? said.text)
  } finally {
    useCredentialsStore.setState({ credentials })
  }
}
