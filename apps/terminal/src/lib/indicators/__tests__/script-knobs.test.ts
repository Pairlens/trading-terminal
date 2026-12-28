// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import {
  applyChange,
  knobChange,
  metaWithKnobs,
  numbersBack,
  onlyNumbersMoved,
  readKnobs,
  stepKnob,
  writeNumber,
} from '@/lib/indicators/script-knobs'
import { EXAMPLE_SCRIPTS } from '@/lib/python/examples'

const set = (source: string, id: string, value: number | boolean | string) => {
  const change = knobChange(source, id, value)
  return change ? applyChange(source, change) : null
}

describe('readKnobs', () => {
  test('finds the default of every kind of input, named or in order', () => {
    const { knobs } = readKnobs(`
meta = indicator(
    title='A (b, c)',
    inputs=[
        input.int('length', default=14, min=2, max=100),
        input.float("mult", 2.5, 0.5, 10.0, step=0.1, label='x, y'),
        input.bool('fill', default=True),
        input.source('src', 'close'),
        input.choice('kind', options=['sma', 'ema'], default='ema'),
    ],
)`)
    expect(knobs.get('input:length')).toMatchObject({
      kind: 'int',
      value: 14,
      min: 2,
      max: 100,
      step: undefined,
    })
    expect(knobs.get('input:mult')).toMatchObject({
      kind: 'float',
      value: 2.5,
      min: 0.5,
      max: 10,
      step: 0.1,
    })
    expect(knobs.get('input:fill')?.value).toBe(true)
    expect(knobs.get('input:src')?.value).toBe('close')
    expect(knobs.get('input:kind')?.value).toBe('ema')
  })

  test('leaves comments, strings and computed values alone', () => {
    const { knobs, fixed } = readKnobs(`
# input.int('gone', default=3)
note = "input.int('text', default=4)"
meta = strategy(
    'S',
    inputs=[input.int('length', default=BASE * 2), input.int('a', default=5)],
    stop_loss=STOP,
    fee=0.001,
)`)
    expect([...knobs.keys()]).toEqual(['input:a', 'strategy:fee'])
    expect([...fixed]).toEqual(['input:length', 'strategy:stop_loss'])
  })

  test('survives code that is half typed', () => {
    expect(
      readKnobs(`meta = strategy(inputs=[input.int('a', default=`),
    ).toEqual({ knobs: new Map(), fixed: new Set(), strategy: false })
    expect(
      readKnobs(`x = 'never closed\ninput.int('a', default=3)`).knobs.size,
    ).toBe(1)
  })

  test('reads every script that ships with the app', () => {
    for (const example of EXAMPLE_SCRIPTS) {
      const { knobs, fixed, strategy } = readKnobs(example.source)
      expect(strategy).toBe(example.kind === 'strategy')
      expect(knobs.size).toBeGreaterThan(0)
      expect(fixed.size).toBe(0)
      for (const knob of knobs.values()) {
        expect(example.source.slice(knob.from, knob.to)).not.toContain(',')
      }
    }
  })
})

describe('knobChange', () => {
  const source = `meta = strategy(
    title='S',
    inputs=[input.float('mult', default=3.0)],
    position_size=1.0,  # all of it
)
`
  test('writes a number the way the code does', () => {
    expect(set(source, 'input:mult', 3.2)).toContain('default=3.2)')
    expect(set(source, 'input:mult', 4)).toContain('default=4.0)')
    expect(set(source, 'strategy:position_size', 0.25)).toContain(
      'position_size=0.25,  # all of it',
    )
    expect(set(source, 'input:mult', 3)).toBeNull()
  })

  test('adds a setting the script does not name yet', () => {
    const next = set(source, 'strategy:stop_loss', 0.03)
    expect(next).toBe(`meta = strategy(
    title='S',
    inputs=[input.float('mult', default=3.0)],
    position_size=1.0,  # all of it
    stop_loss=0.03,
)
`)
    expect(set(`meta = strategy('S')`, 'strategy:max_bars', 12)).toBe(
      `meta = strategy('S', max_bars=12)`,
    )
    expect(
      set(`meta = strategy('S', stop_loss=None)`, 'strategy:stop_loss', 0.02),
    ).toBe(`meta = strategy('S', stop_loss=0.02)`)
  })

  test('refuses what it cannot write', () => {
    expect(
      set(`meta = strategy('S', stop_loss=STOP)`, 'strategy:stop_loss', 0.02),
    ).toBeNull()
    expect(set(source, 'input:other', 3)).toBeNull()
    expect(set(`meta = indicator('S')`, 'strategy:fee', 0)).toBeNull()
  })
})

test('stepKnob stays on the grid and in range', () => {
  const knob = { kind: 'float', min: 0, max: 0.1, step: 0.005 } as const
  expect(stepKnob(knob, 0.03, 1)).toBe(0.035)
  expect(stepKnob(knob, 0.03, -20)).toBe(0)
  expect(stepKnob(knob, 0.03, 99)).toBe(0.1)
  expect(stepKnob({ kind: 'int' }, 14, 3)).toBe(17)
})

test('writeNumber', () => {
  expect(writeNumber(0.1 + 0.2, 'float')).toBe('0.3')
  expect(writeNumber(10_000, 'float')).toBe('10000.0')
  expect(writeNumber(7.6, 'int')).toBe('8')
})

test('metaWithKnobs brings the last run up to date', () => {
  const meta: CustomIndicatorMeta = {
    id: 's',
    title: 'S',
    pane: 'overlay',
    inputs: [{ kind: 'int', key: 'fast', default: 21 }],
    series: [],
    strategy: {
      initialCapital: 10_000,
      positionSize: 1,
      fee: 0.001,
      slippage: 0,
      allowShort: true,
      risk: { takeProfit: 0.06 },
    },
  }
  const next = metaWithKnobs(
    meta,
    readKnobs(
      `meta = strategy('S', inputs=[input.int('fast', default=12)], stop_loss=0.02, allow_short=False)`,
    ),
  )
  expect(next.inputs[0].default).toBe(12)
  expect(next.strategy).toMatchObject({
    allowShort: false,
    positionSize: 1,
    risk: { stopLoss: 0.02, takeProfit: 0.06 },
  })
})

describe('numbersBack', () => {
  const saved = `meta = strategy('S', inputs=[input.int('fast', default=21), input.bool('long', default=True)], stop_loss=0.03)
def compute(ctx):
    return {}
`

  test('puts the numbers back and keeps what was written since', () => {
    const now = saved
      .replace('default=21', 'default=34')
      .replace('stop_loss=0.03', 'stop_loss=0.08')
      .replace('return {}', "return {'x': 1}")
    expect(numbersBack(now, saved)).toBe(
      saved.replace('return {}', "return {'x': 1}"),
    )
  })

  test('turns off an exit that the saved script did not have', () => {
    const now = saved.replace('stop_loss=0.03', 'stop_loss=0.03, max_bars=12')
    const back = readKnobs(numbersBack(now, saved)).knobs
    expect(back.get('strategy:max_bars')?.value).toBe(0)
    expect(back.get('strategy:stop_loss')?.value).toBe(0.03)
  })

  test('the same text when nothing moved', () => {
    expect(numbersBack(saved, saved)).toBe(saved)
  })
})

describe('onlyNumbersMoved', () => {
  const strategies = EXAMPLE_SCRIPTS.filter(({ kind }) => kind === 'strategy')

  test('says so for every number that can be dragged in a template', () => {
    for (const { source } of EXAMPLE_SCRIPTS) {
      for (const { id, value } of readKnobs(source).knobs.values()) {
        if (typeof value !== 'number') continue
        const moved = set(source, id, value + 1)
        expect(moved).not.toBe(source)
        expect(onlyNumbersMoved(moved ?? '', source)).toBe(true)
      }
    }
  })

  test('knows a setting that was dragged in for the first time', () => {
    let added = 0
    for (const { source } of strategies) {
      for (const id of ['strategy:max_bars', 'strategy:trailing_stop']) {
        if (readKnobs(source).knobs.has(id)) continue
        const moved = set(source, id, 3)
        if (moved === null) continue
        added += 1
        expect(onlyNumbersMoved(moved, source)).toBe(true)
      }
    }
    expect(added).toBeGreaterThan(0)
  })

  test('says no when anything else was written', () => {
    const [{ source }] = EXAMPLE_SCRIPTS
    expect(onlyNumbersMoved(source, source)).toBe(true)
    expect(onlyNumbersMoved(`x = 1\n${source}`, source)).toBe(false)
    expect(onlyNumbersMoved(source.replace('compute', 'work'), source)).toBe(
      false,
    )
    expect(
      onlyNumbersMoved(
        "meta = indicator('A', inputs=[input.int('a', 5), input.int('b', 6)])",
        "meta = indicator('A', inputs=[input.int('a', 5)])",
      ),
    ).toBe(false)
  })
})
