// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An AI for tests. It answers in the page, because a test has no other way to
 * send an answer in pieces, and nothing leaves it.
 */
import type { BrowserContext } from '@playwright/test'

/** One answer of it: what it says, and the tools it calls after that. */
export type PretendStep = {
  text?: string
  calls?: Array<{ name: string; args: object }>
}

/** Where the AI would be. */
const AI = 'http://127.0.0.1:11434/v1'

/** What makes the terminal use it, for `localStorage`. */
export const WITH_PRETEND_AI = {
  'pairlens:ai.provider': 'local-inference',
  'pairlens:plugin-ledger': JSON.stringify({
    'local-inference': {
      pluginId: 'local-inference',
      source: 'bootstrap',
      enabled: true,
      config: { baseUrl: AI, model: 'slow' },
      version: '0.1.0',
    },
  }),
}

/** After a question it goes through the steps, one with every request. */
export const pretendAi = (
  context: BrowserContext,
  steps: Array<PretendStep>,
): Promise<unknown> =>
  context.addInitScript(answerInThePage, { address: AI, steps })

function answerInThePage({
  address,
  steps,
}: {
  address: string
  steps: Array<PretendStep>
}) {
  const real = window.fetch
  const headers = { 'content-type': 'text/event-stream' }
  const answer = async (to: RequestInfo | URL, init?: RequestInit) => {
    const url = to instanceof Request ? to.url : String(to)
    if (!url.startsWith(address)) return real(to, init)
    if (init?.method !== 'POST')
      return Response.json({ data: [{ id: 'slow' }] })
    const { messages } = JSON.parse(String(init.body)) as {
      messages: Array<{ role: string }>
    }
    const roles = messages.map(({ role }) => role)
    const done = roles
      .slice(roles.lastIndexOf('user'))
      .filter((role) => role === 'assistant').length
    const { text = '', calls = [] } = steps[Math.min(done, steps.length - 1)]
    const pieces: Array<[object, string | null]> = [
      [{ role: 'assistant' }, null],
      ...(text.match(/[^]{1,24}/g) ?? []).map((content): [object, null] => [
        { content },
        null,
      ]),
      ...calls.map(({ name, args }, index): [object, null] => [
        {
          tool_calls: [
            {
              index,
              id: `call-${done}-${index}`,
              type: 'function',
              function: { name, arguments: JSON.stringify(args) },
            },
          ],
        },
        null,
      ]),
      [{}, calls.length > 0 ? 'tool_calls' : 'stop'],
    ]
    const lines = pieces.map(
      ([delta, finish_reason]) =>
        `data: ${JSON.stringify({
          id: 'x',
          object: 'chat.completion.chunk',
          created: 1,
          model: 'slow',
          choices: [{ index: 0, delta, finish_reason }],
        })}\n\n`,
    )
    const bytes = new TextEncoder()
    const body = new ReadableStream({
      async pull(stream) {
        await new Promise((resolve) => setTimeout(resolve, 12))
        const line = lines.shift()
        if (line) stream.enqueue(bytes.encode(line))
        else stream.close()
      },
    })
    return new Response(body, { headers })
  }
  Object.assign(window, { fetch: answer })
}
