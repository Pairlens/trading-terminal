// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /agents says is what the terminal does: the same switches with the same
// tools behind them, the same setup for each agent, the same words back.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { CLIENTS, FIRST_ON, HEARD, PORT, REACH, SETUP, TOKEN } from '../content'
import { BUILDS, ORDER, progressAt } from '../sessions'
import {
  FIRST_PERMITS,
  PERMITS,
  TOOLS,
} from '../../../../../terminal/src/lib/agents/permits'
import type { Client } from '../content'

const root = join(import.meta.dir, '../../../../../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const { agentSetup } = (await import(
  join(root, 'apps/terminal/src/lib/agents/apps.ts')
)) as {
  agentSetup: (
    app: Client['id'],
    port: number,
    token: string,
  ) => { text: string }
}
const words = JSON.parse(
  read('apps/terminal/src/locales/en/translation.json'),
) as { agents: { may: Record<string, string> } }

describe('what an agent can reach', () => {
  test('the switches of the terminal, by their own names', () => {
    expect(REACH.map(({ id }) => id)).toEqual([...PERMITS])
    for (const { id, name } of REACH) expect(words.agents.may[id]).toBe(name)
    expect(FIRST_ON).toEqual(FIRST_PERMITS)
  })
  for (const { id, tools } of REACH)
    test(`how many tools ${id} opens`, () => {
      expect(tools).toBe(TOOLS[id].length)
    })
})

describe('how an agent is connected', () => {
  for (const { id } of CLIENTS)
    test(id, () => {
      expect(SETUP[id]).toBe(agentSetup(id, PORT, TOKEN).text)
    })
  test('at the port Pairlens tries first', () => {
    expect(read('apps/desktop/src-tauri/src/agent_door.rs')).toContain(
      `const FIRST_PORT: u16 = ${PORT};`,
    )
  })
})

test('what an agent hears about its order', () => {
  const orders = read('apps/terminal/src/lib/agents/orders.ts')
  for (const { status, message } of Object.values(HEARD)) {
    expect(orders).toContain(`status: '${status}'`)
    expect(orders).toContain(message)
  }
})

describe('the films', () => {
  const offered: ReadonlyArray<string> = Object.values(TOOLS).flat()
  // What a board offers while it is open, reached through use_screen_action.
  const permits = read('apps/terminal/src/lib/agents/permits.ts')
  for (const { id, lines } of [ORDER, ...BUILDS]) {
    test(`${id}: tools an agent has, in the order of the film`, () => {
      for (const line of lines)
        if (line.is === 'tool')
          expect(
            offered.includes(line.text) || permits.includes(`'${line.text}'`),
          ).toBe(true)
      const times = lines.map(({ at }) => at)
      expect(times).toEqual([...times].sort((a, b) => a - b))
    })
    test(`${id}: a film for a computer and one for a phone`, () => {
      for (const size of ['wide', 'phone'])
        for (const end of ['.webm', '.mp4', '.webp', '-end.webp'])
          expect(
            existsSync(
              join(
                root,
                `apps/marketing/public/screens/agents-${id}-${size}${end}`,
              ),
            ),
          ).toBe(true)
    })
  }

  test('the words keep up with the film', () => {
    expect(progressAt(ORDER.lines, 0)).toEqual({ shown: 0, typed: Infinity })
    const typing = progressAt(ORDER.lines, 1)
    expect(typing.shown).toBe(1)
    expect(typing.typed).toBeGreaterThan(20)
    expect(typing.typed).toBeLessThan(ORDER.lines[0].text.length)
    expect(progressAt(ORDER.lines, 2)).toEqual({ shown: 1, typed: Infinity })
    expect(progressAt(ORDER.lines, 60).shown).toBe(ORDER.lines.length)
  })
})
