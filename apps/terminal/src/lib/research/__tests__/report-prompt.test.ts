// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'

import { buildReportInstructions, buildReportPrompt } from '../report-prompt'
import { Library } from '../web'
import en from '@/locales/en/translation.json'
import { slugify } from '@/components/research/parse-research-sections'
import { SECTION_TITLES } from '@/components/research/research-heading'

const subject = (cls: (typeof INSTRUMENT_CLASSES)[number]) => ({
  cls,
  market: 'okx',
  id: 'BTC-USDT',
})

describe('the instructions of a report', () => {
  test('every heading has a name in the reader’s language', () => {
    for (const cls of INSTRUMENT_CLASSES) {
      const headings = [
        ...buildReportInstructions(subject(cls)).matchAll(/^### (.+)$/gm),
      ].map(([, heading]) => heading)
      expect(headings[0]).toBe('Executive Summary')
      expect(headings).toContain('What Would Prove It Wrong')
      for (const heading of headings) {
        const key = SECTION_TITLES[slugify(heading)]
        expect(key?.startsWith('research.headings.')).toBe(true)
        expect(
          en.research.headings[
            key.split('.')[2] as keyof typeof en.research.headings
          ],
        ).toBeString()
      }
    }
  })

  test('levels carry the sign of what the pair is quoted in', () => {
    expect(buildReportInstructions(subject('spot'))).toContain(
      '**Support**: $level, $level',
    )
    expect(
      buildReportInstructions({ cls: 'spot', market: 'okx', id: 'ETH-EUR' }),
    ).toContain('**Resistance**: €level')
    expect(buildReportInstructions(subject('stocks'))).not.toContain('{unit}')
  })

  test('a prediction gets a price per outcome, and no chart levels', () => {
    const told = buildReportInstructions(subject('prediction'))
    expect(told).toContain('### How It Settles')
    expect(told).not.toContain('**Support**')
  })

  test('says which language to write in', () => {
    expect(
      buildReportInstructions(subject('spot'), { language: 'Spanish' }),
    ).toContain('Write in Spanish.')
  })
})

test('the prompt lists the pages, or says that there are none', () => {
  const library = new Library()
  const write = () =>
    buildReportPrompt(
      subject('spot'),
      {
        name: 'BTC',
        facts: [{ title: 'Chart', text: '{"last":1}' }],
        news: [],
      },
      { notes: 'A vote on Friday.', facts: [] },
      library,
      'Why did it drop?',
    )
  expect(write()).toContain('(None.')
  library.add([
    { url: 'https://a.com', title: 'A', excerpt: 'text', publishDate: '2026' },
  ])
  const prompt = write()
  expect(prompt).toContain('- [A](https://a.com) (published 2026): text')
  for (const part of ['{"last":1}', 'A vote on Friday.', 'Why did it drop?'])
    expect(prompt).toContain(part)
})
