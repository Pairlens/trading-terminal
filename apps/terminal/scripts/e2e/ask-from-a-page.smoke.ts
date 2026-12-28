// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Build with AI" on a page, while the assistant is in the middle of another
 * conversation. The request gets a conversation of its own, and the one before
 * it goes on as if nobody had pressed anything.
 */
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const QUESTION = 'Why did bitcoin fall this morning?'
const REQUEST = 'Set up an alert'
/** One of the examples on the page while it has no alerts yet. */
const IDEA = 'A 5% move in an hour'
/** To this the AI answers by setting a check for a minute from now. */
const LATER = 'Look at bitcoin again in a minute'

/** Where the AI would be. Nothing leaves the page: see `talkingAi`. */
const AI = 'http://127.0.0.1:11434/v1'

/**
 * An AI that takes two seconds over every answer, and ends it by saying what
 * it was asked. It answers in the page, because a test has no other way to
 * send an answer in pieces.
 */
function talkingAi({ address, request, later }: Record<string, string>) {
  const real = window.fetch
  const answer = async (to: RequestInfo | URL, init?: RequestInit) => {
    const url = to instanceof Request ? to.url : String(to)
    if (!url.startsWith(address)) return real(to, init)
    if (init?.method !== 'POST')
      return Response.json({ data: [{ id: 'slow' }] })
    const { messages, stream } = JSON.parse(String(init.body)) as {
      messages: Array<{ role: string; content: unknown }>
      stream?: boolean
    }
    const about = { id: 'x', created: 1, model: 'slow' }
    // The name of a conversation is asked for on its own. The first words do.
    if (!stream)
      return Response.json({
        ...about,
        object: 'chat.completion',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: '' },
            finish_reason: 'stop',
          },
        ],
      })
    const asked = messages.filter(({ role }) => role === 'user')
    const last = JSON.stringify(asked.at(-1)?.content)
    const check = {
      name: 'schedule_check',
      arguments: JSON.stringify({ delayMinutes: 1, instruction: 'Look.' }),
    }
    const sets = last.includes(later) && messages.at(-1)?.role === 'user'
    const words = [
      ...Array.from({ length: 40 }, () => 'Let me think. '),
      last.includes(request) ? 'That was the alert.' : 'That was the fall.',
      ` Questions so far: ${asked.length}.`,
    ]
    const calls = [{ index: 0, id: 'later', type: 'function', function: check }]
    const steps: Array<[object, string | null]> = [
      [{ role: 'assistant' }, null],
      ...(sets
        ? [[{ tool_calls: calls }, null] as [object, null]]
        : words.map((content): [object, null] => [{ content }, null])),
      [{}, sets ? 'tool_calls' : 'stop'],
    ]
    const lines = steps.map(
      ([delta, finish_reason]) =>
        `data: ${JSON.stringify({
          ...about,
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta, finish_reason }],
        })}\n\n`,
    )
    const bytes = new TextEncoder()
    const body = new ReadableStream({
      async pull(controller) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        const line = lines.shift()
        if (line) controller.enqueue(bytes.encode(line))
        else controller.close()
      },
    })
    return new Response(body, {
      headers: { 'content-type': 'text/event-stream' },
    })
  }
  Object.assign(window, { fetch: answer })
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
  await context.addInitScript(talkingAi, {
    address: AI,
    request: REQUEST,
    later: LATER,
  })
  await context.addInitScript(
    (stored) => {
      for (const [key, value] of Object.entries(stored))
        localStorage.setItem(key, value)
    },
    {
      'pairlens:analytics-enabled': 'false',
      'pairlens:section-tours-disabled': '1',
      'pairlens:get-started-dismissed': '1',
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
    },
  )
})

const chat = (page: Page) => page.getByRole('dialog', { name: 'Assistant' })
const history = (page: Page) =>
  chat(page).getByRole('button', { name: 'Earlier conversations' })

/** Asks something on the alerts page and waits until the answer has begun. */
async function askFirst(page: Page, question = QUESTION) {
  await page.goto('/notifications')
  await page.getByRole('button', { name: 'Open the assistant' }).click()
  // The word for the AI is there once the AI is.
  await expect(chat(page).getByText('slow', { exact: true })).toBeVisible()
  await chat(page).getByRole('textbox').fill(question)
  await chat(page).getByRole('textbox').press('Enter')
  await expect(chat(page)).toContainText('Let me think.')
}

test('an alert is a conversation of its own, and the one before it goes on', async ({
  page,
}) => {
  // The menu with "Build with AI" stands above a list that has something in it.
  await page.addInitScript(() => {
    const flow = { version: 1, id: 'a', name: 'My flow', steps: [], edges: [] }
    localStorage.setItem(
      'pairlens:notification-rules',
      JSON.stringify([{ ...flow, createdAt: 1, updatedAt: 1 }]),
    )
  })
  await askFirst(page)
  // In the middle of the first answer.
  await chat(page).getByRole('button', { name: 'Minimize' }).click()
  await page.getByTitle('Create alert').click()
  await page.getByRole('menuitem', { name: 'Build with AI' }).click()

  await expect(chat(page)).toContainText('That was the alert.')
  await expect(chat(page)).toContainText('Questions so far: 1.')
  await expect(chat(page)).not.toContainText(QUESTION)

  await expect(history(page)).toContainText('2')
  await history(page).click()
  await chat(page).getByText(QUESTION).click()
  await expect(chat(page)).toContainText('That was the fall.')
  await expect(chat(page)).toContainText('Questions so far: 1.')
  await expect(chat(page)).not.toContainText(REQUEST)
})

test('it comes up from under the list of conversations', async ({ page }) => {
  await askFirst(page)
  await expect(chat(page)).toContainText('That was the fall.')
  await history(page).click()
  const find = chat(page).getByLabel('Find a conversation')
  await expect(find).toBeVisible()
  await page.getByRole('button', { name: IDEA }).click()
  await expect(chat(page)).toContainText('Questions so far: 1.')
  await expect(chat(page)).not.toContainText(QUESTION)
  await expect(find).toBeHidden()
})

test('an empty conversation is taken, and pressing twice asks once', async ({
  page,
}) => {
  await page.goto('/notifications')
  await page.getByRole('button', { name: IDEA }).dblclick()
  await expect(chat(page)).toContainText('Questions so far: 1.')
  await expect(history(page)).toContainText('1')
})

test('a check for later comes back to the conversation that set it', async ({
  page,
}) => {
  await page.clock.install()
  await askFirst(page, LATER)
  await expect(chat(page)).toContainText('Questions so far: 1.')
  await page.getByRole('button', { name: IDEA }).click()
  await expect(chat(page)).not.toContainText(LATER)
  await expect(chat(page)).toContainText('Questions so far: 1.')

  await page.clock.fastForward(61_000)
  await expect(history(page)).toHaveAccessibleName(/one has a new answer/)
  await expect(chat(page)).not.toContainText('Questions so far: 2.')
  await history(page).click()
  await chat(page).getByText(LATER).click()
  await expect(chat(page)).toContainText('Questions so far: 2.')
})
