// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { onlyThese, readJunit } from '../live'
import { pushText, summarize } from '../report'

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="4" failures="2">
  <testsuite name="live">
    <testcase name="okx: a chart opens" classname="live" time="1.05" />
    <testcase name="kucoin: a chart opens" classname="live" time="0.3">
      <failure type="Error" message="kucoin: a chart opens: the newest bar is 9 hours old&#10;&#10;Expected: false&#10;Received: true&#10;">Error</failure>
    </testcase>
    <testcase name="a &quot;quoted&quot; &amp; odd (one)" classname="live" time="0.3">
      <failure type="AssertionError" />
    </testcase>
    <testcase name="bybit: a chart opens" classname="live" time="0">
      <skipped />
    </testcase>
  </testsuite>
</testsuites>`

describe('what the tests left behind', () => {
  it('says which checks ran and why one failed', () => {
    expect(readJunit(XML)).toEqual({
      ran: [
        'okx: a chart opens',
        'kucoin: a chart opens',
        'a "quoted" & odd (one)',
      ],
      failed: [
        {
          name: 'kucoin: a chart opens',
          why: 'the newest bar is 9 hours old',
        },
        { name: 'a "quoted" & odd (one)' },
      ],
    })
  })

  it('asks the failed ones again and nothing else', () => {
    const only = new RegExp(onlyThese(['a (b)', 'li.fi: moves']))
    expect(only.test('live sources a (b)')).toBe(true)
    expect(only.test('live sources li.fi: moves')).toBe(true)
    expect(only.test('live sources lixfi: moves')).toBe(false)
  })
})

describe('the message', () => {
  const fine = { part: 'exchanges', checked: 20, failed: [] }

  it('is quiet when every part ran and passed', () => {
    expect(summarize(['exchanges'], [fine])).toEqual({
      ok: true,
      finished: true,
      title: 'Nightly run: all 20 checks passed',
      lines: [],
    })
  })

  it('counts a part that left no report, and one that checked nothing', () => {
    const { ok, finished, title, lines } = summarize(
      ['exchanges', 'sources', 'windows'],
      [fine, { part: 'sources', checked: 0, failed: [] }],
    )
    expect(ok).toBe(false)
    expect(finished).toBe(false)
    expect(title).toBe('Nightly run: 2 of 3 parts did not finish')
    expect(lines).toEqual([
      'sources: checked nothing',
      'windows: did not finish',
    ])
  })

  it('tells an exchange that failed from a part that broke', () => {
    const summary = summarize(
      ['exchanges'],
      [{ part: 'exchanges', checked: 20, failed: [{ name: 'okx: is down' }] }],
    )
    expect(summary).toEqual({
      ok: false,
      finished: true,
      title: 'Nightly run: 1 of 20 checks failed',
      lines: ['okx: is down'],
    })
  })

  it('fits a phone', () => {
    const failed = Array.from({ length: 9 }, (_, i) => ({
      name: `exchange ${i}`,
      why: 'x'.repeat(300),
    }))
    const text = pushText(
      summarize(['exchanges'], [{ part: 'exchanges', checked: 20, failed }]),
    )
    expect(text.split('\n')).toHaveLength(7)
    expect(text).toEndWith('and 3 more')
    expect(text.length).toBeLessThan(1_000)
  })
})
