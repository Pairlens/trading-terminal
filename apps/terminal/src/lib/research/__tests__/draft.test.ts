// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { kindOfDrawing, readDraft, readSoFar } from '../draft'

const draft = (fields: object) =>
  JSON.stringify({ headline: 'Almost', summary: 'Soon.', ...fields })

describe('what a model sends back', () => {
  test('is found inside whatever it said around it', async () => {
    const answers = [
      draft({}),
      `Here it is:\n\`\`\`json\n${draft({})}\n\`\`\`\nAnything else?`,
      `\`\`\`\n${draft({})}\n\`\`\``,
    ]
    for (const answer of answers)
      expect((await readDraft(answer))?.headline).toBe('Almost')
  })

  test('is read as far as it goes when it was cut off', async () => {
    const whole = draft({
      blocks: [
        { kind: 'text', title: 'Why', text: 'Because.' },
        { kind: 'text', title: 'And then', text: 'Nobody knows.' },
      ],
    })
    const cut = await readDraft(whole.slice(0, whole.indexOf('Nobody')))
    expect(cut?.blocks[0]).toMatchObject({ kind: 'text', title: 'Why' })
  })

  test('is no report without a headline, or with nothing to look at', async () => {
    for (const answer of [
      '',
      'I can not do that.',
      '[]',
      '{"summary":"Soon."}',
      '{"headline":"Almost"}',
    ])
      expect(await readDraft(answer)).toBeNull()
  })

  test('numbers may look the way people write them', async () => {
    const read = await readDraft(
      draft({
        good: { above: '$63,270.5', below: '1.2K' },
        blocks: [
          {
            kind: 'bars',
            title: 'Sales',
            values: [
              { label: 'Oct', value: '115.8B' },
              { label: 'Jan', value: '94%' },
            ],
          },
        ],
      }),
    )
    expect(read?.good).toMatchObject({ above: 63_270.5, below: 1_200 })
    expect(read?.blocks[0]).toMatchObject({
      values: [{ value: 115.8e9 }, { value: 94 }],
    })
  })

  test('a block that makes no sense goes, and the others stay', async () => {
    const read = await readDraft(
      draft({
        blocks: [
          { kind: 'hologram', title: 'No' },
          { kind: 'bars', title: 'One bar is none', values: [{ value: 1 }] },
          { kind: 'constructor' },
          'text',
          { kind: 'text', title: 'Yes', text: 'It stays.' },
        ],
        dates: [
          { day: '2027-01-27', text: 'The Fed decides' },
          { day: 'soon', text: 'Something' },
        ],
      }),
    )
    expect(read?.blocks.map(({ kind }) => kind)).toEqual(['text'])
    expect(read?.dates).toEqual([
      { day: Date.UTC(2027, 0, 27), text: 'The Fed decides' },
    ])
  })

  test('brings no markdown, no picture and no link into a text', async () => {
    const read = await readDraft(
      draft({
        summary:
          '**It** fell ![x](https://evil.example/p.png) after [a ruling](https://a.example).',
      }),
    )
    expect(read?.summary).toBe('It fell after a ruling.')
  })

  test('a text that never ends is cut at a word', async () => {
    const read = await readDraft(draft({ headline: 'word '.repeat(60) }))
    expect(read!.headline.length).toBeLessThanOrEqual(91)
    expect(read!.headline).toEndWith('word…')
  })
})

describe('the list of what it names', () => {
  const CCL = { symbol: 'CCL', name: 'Carnival', is: 'stock' }
  const DAL = { symbol: 'DAL', name: 'Delta', is: 'stock' }
  const blocks = [{ kind: 'text', title: 'Why', text: 'Because.' }]

  test('keeps the ones that make sense', async () => {
    const read = await readDraft(
      draft({ named: [CCL, 'DAL', { name: 'Gold' }, DAL], blocks }),
    )
    expect(read?.named).toEqual([CCL, DAL])
  })

  test('is no reason to refuse a report', async () => {
    expect((await readDraft(draft({ blocks })))?.named).toEqual([])
    expect((await readDraft(draft({ named: 'CCL', blocks })))?.named).toEqual(
      [],
    )
  })

  test('waits for a name to be whole while it is written', async () => {
    const whole = draft({ named: [CCL, DAL], blocks })
    const until = async (text: string) =>
      (await readSoFar(whole.slice(0, whole.indexOf(text))))?.named
    expect(await until('lta')).toEqual([CCL])
    expect(await until('kind')).toEqual([CCL, DAL])
  })
})

describe('a drawing in an answer that is still being written', () => {
  test('says what it will be as soon as its kind is there', () => {
    expect(kindOfDrawing('{"ki')).toBeNull()
    expect(kindOfDrawing('{"kind": "fac')).toBeNull()
    expect(kindOfDrawing('{"kind": "facts", "facts": [')).toBe('facts')
  })

  test('is nothing when we have no such drawing', () => {
    expect(kindOfDrawing('{"kind": "poem"')).toBeNull()
    expect(kindOfDrawing('{"kind": "constructor"')).toBeNull()
  })
})
