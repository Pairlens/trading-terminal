// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every report costs somebody a part of what they pay their AI for. So most
 * of this is about when one is NOT started.
 */
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'
import {
  DAY,
  TODAY,
  askOf,
  coin,
  entryOf,
  reportOf,
  savedList,
} from './fixtures'
import { by, report, scripted, world } from './pretend'
import type { AiChoice } from '@/lib/ai/ai-choice'
import type { ResearchEntry } from '@/stores/research-store'
import type { MockLanguageModelV3 } from 'ai/test'

const storage = installBrowserGlobals()

const { useResearchStore, researchEntry } =
  await import('@/stores/research-store')
const { useAnswersLive, useResearchLive } = await import('../live')
const desk = await import('../desk')

const chart = askOf({ about: { kind: 'one', ...coin('BTC') } })
const out = { at: TODAY, by: 'day' } as const

let ended: Array<ResearchEntry> = []
let close = () => {}

/** Opens the terminal with this AI connected, or with none. */
function open(ai: AiChoice | null) {
  close()
  const deps = world()
  const list = ai ? [ai.provider] : []
  Object.assign(deps.pluginManager, {
    getActivePlugins: () => list,
    getPluginForCapability: (capability: string) =>
      capability === 'ai:inference' ? (list[0] ?? null) : null,
  })
  close = desk.openDesk({
    deps: () => deps,
    onEnded: (entry) => ended.push(entry),
  })
}

const settled = async (id: string) => {
  for (let i = 0; i < 100 && desk.isWorkingHere(id); i++) await Bun.sleep(5)
  return researchEntry(id)
}
const put = (...items: Array<ResearchEntry>) => {
  storage.setItem(...savedList(items))
  useResearchStore.setState({ items })
}
const calls = (model: MockLanguageModelV3) => model.doStreamCalls.length

beforeEach(() => {
  storage.clear()
  ended = []
  useResearchStore.setState({ items: [], reports: {} })
})
afterEach(() => {
  close()
  close = () => {}
})

describe('a report from the desk', () => {
  test('is written, saved and told about', async () => {
    const model = scripted({ text: report })
    open(by(model))
    const { id, status } = desk.startResearch(chart, { language: 'en' })
    expect(status).toBe('working')
    expect(useResearchLive.getState().live[id].minutes).toBeGreaterThan(0)
    const done = await settled(id)
    expect(done).toMatchObject({
      status: 'done',
      headline: 'Not yet',
      origin: 'page',
      again: false,
      ai: { providerName: 'Groq' },
    })
    expect(done?.good?.day).toBeGreaterThan(Date.now())
    expect(ended.map((entry) => entry.id)).toEqual([id])
    expect(useResearchLive.getState().live[id]).toBeUndefined()
  })

  test('waits when no AI is connected, and starts when one is', async () => {
    open(null)
    const { id, status } = desk.startResearch(chart, { language: 'en' })
    expect(status).toBe('waiting')
    desk.answerWaiting()
    expect(researchEntry(id)?.status).toBe('waiting')
    open(by(scripted({ text: report })))
    desk.answerWaiting()
    expect((await settled(id))?.status).toBe('done')
  })

  test('two at a time, the others stand in line', async () => {
    open(by(scripted({ text: report })))
    const ids = ['BTC', 'ETH', 'SOL'].map(
      (symbol) =>
        desk.startResearch(askOf({ about: { kind: 'one', ...coin(symbol) } }), {
          language: 'en',
        }).id,
    )
    const { live } = useResearchLive.getState()
    expect(ids.map((id) => live[id].startedAt !== null)).toEqual([
      true,
      true,
      false,
    ])
    for (const id of ids) expect((await settled(id))?.status).toBe('done')
  })

  test('that was thrown away says nothing more', async () => {
    open(by(scripted({ text: report })))
    const { id } = desk.startResearch(chart, { language: 'en' })
    desk.forgetResearch(id)
    await settled(id)
    expect(researchEntry(id)).toBeUndefined()
    expect(ended).toEqual([])
  })

  test('that failed keeps the question and the reason, and goes on when asked', async () => {
    const quiet = spyOn(console, 'warn').mockImplementation(() => {})
    open(by(scripted({ error: 'insufficient_quota' })))
    const { id } = desk.startResearch(chart, { language: 'en' })
    const failed = await settled(id)
    expect(failed?.status).toBe('failed')
    expect(failed?.failure?.kind).toBe('quota')
    expect(desk.goOnWith(id, by(scripted({ text: report })))).toBe(true)
    expect((await settled(id))?.status).toBe('done')
    // There is nothing to go on with any more.
    expect(desk.goOnWith(id)).toBe(false)
    quiet.mockRestore()
  })
})

describe('looking again', () => {
  const old = entryOf({ ask: chart, id: 'r-old', out })
  const start = (over: Partial<ResearchEntry> = {}) => {
    const entry = { ...old, ...over }
    put(entry)
    useResearchStore.setState({
      reports: { [entry.id]: reportOf({ headline: 'It holds' }) },
    })
    return entry
  }

  test('never by itself, unless that was turned on', async () => {
    const model = scripted({ text: report })
    open(by(model))
    expect(desk.onOutOfDate(start(), out)).toBeNull()
    await Bun.sleep(20)
    expect(calls(model)).toBe(0)
    expect(useResearchStore.getState().items).toHaveLength(1)
  })

  test('once each time, when it was', async () => {
    const model = scripted({ text: report })
    open(by(model))
    const entry = start({ again: true })
    const next = desk.onOutOfDate(entry, out)!
    expect(next).toMatchObject({
      origin: 'again',
      previous: 'r-old',
      // The new one goes on doing it.
      again: true,
    })
    // The same news a second time finds the look that has begun.
    expect(desk.onOutOfDate(entry, out)?.id).toBe(next.id)
    await settled(next.id)
    expect(calls(model)).toBe(1)
    expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain('It holds')
    expect(researchEntry('r-old')?.next).toBe(next.id)
  })

  test('not without an AI, and then somebody is told', () => {
    open(null)
    expect(desk.onOutOfDate(start({ again: true }), out)).toBeNull()
  })
})

describe('after the terminal was closed', () => {
  const working = (over: Partial<ResearchEntry>) =>
    entryOf({
      ask: chart,
      status: 'working',
      good: undefined,
      askedAt: Date.now() - 60_000,
      ai: {
        provider: 'groq-inference',
        providerName: 'Groq',
        model: 'test',
        modelName: 'Test',
        effort: null,
      },
      ...over,
    })

  test('what was at work goes on', async () => {
    put(working({}))
    open(by(scripted({ text: report })))
    await Bun.sleep(5)
    expect((await settled('r-1'))?.status).toBe('done')
  })

  test('but not for ever, not after days, and not with another AI', async () => {
    const model = scripted({ text: report })
    const items = [
      working({ id: 'often', tries: 3 }),
      working({ id: 'old', askedAt: Date.now() - 2 * DAY }),
      working({ id: 'other', ai: null }),
    ]
    put(...items)
    open(by(model))
    await Bun.sleep(20)
    for (const { id } of items)
      expect(researchEntry(id)).toMatchObject({
        status: 'failed',
        failure: { kind: 'interrupted' },
      })
    expect(calls(model)).toBe(0)
  })
})

describe('a question about a report', () => {
  const answer = { text: 'One fund did.' }
  const asked = (id = 'r-1') => useResearchStore.getState().open(id)?.asked
  const settledAnswer = async (id = 'r-1') => {
    for (let i = 0; i < 200; i++) {
      if (!asked(id)?.some(({ status }) => status === 'working')) break
      await Bun.sleep(5)
    }
    return asked(id)
  }
  beforeEach(() => {
    const entry = entryOf({ ask: chart, readAt: TODAY })
    put(entry)
    useResearchStore.getState().finish('r-1', reportOf(), entry)
    desk.setOnScreen(null)
  })

  test('is answered in the report, and starts no other report', async () => {
    open(by(scripted(answer)))
    desk.setOnScreen('r-1')
    desk.askFollowUp('r-1', '  Who sold?  ')
    expect(await settledAnswer()).toMatchObject([
      {
        question: 'Who sold?',
        status: 'done',
        pieces: [{ kind: 'words', text: 'One fund did.' }],
      },
    ])
    expect(useResearchStore.getState().items).toHaveLength(1)
    // They are looking at it.
    expect(researchEntry('r-1')?.answered).toBeUndefined()
    // It is there after a restart.
    useResearchStore.setState({ reports: {} })
    expect(asked()).toHaveLength(1)
  })

  test('says what it reads in the terminal while it does', async () => {
    open(
      by(
        scripted(
          { calls: [{ name: 'get_candles', input: { pair: 'ETH-USDT' } }] },
          answer,
        ),
      ),
    )
    const looking: Array<unknown> = []
    const stop = useAnswersLive.subscribe(({ live }) => {
      const now = Object.values(live).at(0)
      if (now && now.looking !== looking.at(-1)) looking.push(now.looking)
    })
    desk.askFollowUp('r-1', 'What is ether at?')
    await settledAnswer()
    stop()
    // And nothing once it has it.
    expect(looking).toEqual([
      null,
      { tool: 'get_candles', of: 'ETH-USDT' },
      null,
    ])
  })

  test('keeps what it said on the page while it looks something up', async () => {
    const said: Array<[string, boolean]> = []
    const quiet = useAnswersLive.subscribe(({ live }) => {
      for (const { text, writing } of Object.values(live))
        said.push([text, writing])
    })
    const input = { pair: 'BTC-USDT', market: 'okx', timeframe: '1d' }
    open(
      by(
        scripted(
          { text: 'I will look.', calls: [{ name: 'get_candles', input }] },
          answer,
        ),
      ),
    )
    desk.askFollowUp('r-1', 'Who sold?')
    await settledAnswer()
    quiet()
    // With no words in between, everything below it would jump up and down.
    const words = said.map(([text]) => text)
    expect([...new Set(words)]).toEqual(['', 'I will look.', 'One fund did.'])
    expect(words.lastIndexOf('')).toBeLessThan(words.indexOf('I will look.'))
    expect(said).toContainEqual(['I will look.', false])
  })

  test('is told about to whoever left', async () => {
    open(by(scripted(answer)))
    desk.askFollowUp('r-1', 'Who sold?')
    await settledAnswer()
    await Bun.sleep(5)
    expect(researchEntry('r-1')?.answered?.question).toBe('Who sold?')
  })

  test('comes after the one before it', async () => {
    const model = scripted(answer, { text: 'No.' })
    open(by(model))
    desk.askFollowUp('r-1', 'Who sold?')
    desk.askFollowUp('r-1', 'Will they sell more?')
    const both = await settledAnswer()
    expect(both?.map(({ status }) => status)).toEqual(['done', 'done'])
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain(
      'One fund did.',
    )
  })

  test('waits when no AI is connected, and starts when one is', async () => {
    open(null)
    desk.askFollowUp('r-1', 'Who sold?')
    expect(asked()?.[0].status).toBe('waiting')
    open(by(scripted(answer)))
    desk.answerWaiting()
    expect((await settledAnswer())?.[0].status).toBe('done')
  })

  test('waits for the desk right after a start, whoever is connected', async () => {
    expect(desk.deskIsOpen()).toBe(false)
    desk.askFollowUp('r-1', 'Who sold?')
    expect(asked()?.[0].status).toBe('waiting')
    open(by(scripted(answer)))
    expect(desk.deskIsOpen()).toBe(true)
    desk.answerWaiting()
    expect((await settledAnswer())?.[0].status).toBe('done')
  })

  test('that failed says why, and is asked again only by hand', async () => {
    const quiet = spyOn(console, 'warn').mockImplementation(() => {})
    const model = scripted({ error: 'insufficient_quota' }, answer)
    open(by(model))
    const one = desk.askFollowUp('r-1', 'Who sold?')!
    expect((await settledAnswer())?.[0]).toMatchObject({ status: 'failed' })
    expect(calls(model)).toBe(1)
    expect(desk.askFollowUpAgain('r-1', one.id)).toBe(true)
    const [now] = (await settledAnswer())!
    expect(now.status).toBe('done')
    expect(now.failure).toBeUndefined()
    quiet.mockRestore()
  })

  test('that was thrown away says nothing more', async () => {
    open(by(scripted(answer)))
    const one = desk.askFollowUp('r-1', 'Who sold?')!
    desk.dropFollowUp('r-1', one.id)
    await Bun.sleep(30)
    expect(asked()).toEqual([])
    expect(researchEntry('r-1')?.answered).toBeUndefined()
  })

  test('that was cut off does not go on by itself', async () => {
    const model = scripted(answer)
    open(by(model))
    useResearchStore.getState().follow('r-1', () => [
      {
        id: 'q-1',
        question: 'Who sold?',
        askedAt: TODAY,
        status: 'working',
        ai: null,
        pieces: [],
        sources: [],
        members: [],
      },
    ])
    await desk.settleFollowUps('r-1')
    expect(asked()?.[0]).toMatchObject({
      status: 'failed',
      failure: { kind: 'interrupted' },
    })
    expect(calls(model)).toBe(0)
  })
})
