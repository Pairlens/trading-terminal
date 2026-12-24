// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The chart measures its background from the page, so it has to hear about a
 * colour mode when the page wears it and not when it is asked for.
 */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { readPaintedMode, subscribePaintedMode } from '../use-painted-mode'

const real = {
  document: globalThis.document,
  MutationObserver: globalThis.MutationObserver,
}

let classes: Set<string>
let observers: Array<{ notify: () => void; options: MutationObserverInit }>

beforeEach(() => {
  classes = new Set(['dark'])
  observers = []
  const root = { classList: { contains: (name: string) => classes.has(name) } }
  class FakeObserver {
    constructor(private readonly notify: () => void) {}
    observe(target: unknown, options: MutationObserverInit) {
      expect(target).toBe(root)
      observers.push({ notify: this.notify, options })
    }
    disconnect() {
      observers = observers.filter((o) => o.notify !== this.notify)
    }
  }
  Object.assign(globalThis, {
    document: { documentElement: root },
    MutationObserver: FakeObserver,
  })
})

afterEach(() => {
  Object.assign(globalThis, real)
})

describe('the painted colour mode', () => {
  it('is what the page wears', () => {
    expect(readPaintedMode()).toBe('dark')
    classes = new Set(['light'])
    expect(readPaintedMode()).toBe('light')
    classes = new Set()
    expect(readPaintedMode()).toBe('dark')
  })

  it('is announced once the class has changed, until unsubscribed', () => {
    const heard: Array<string> = []
    const stop = subscribePaintedMode(() => heard.push(readPaintedMode()))
    expect(observers[0]?.options.attributeFilter).toEqual(['class'])

    classes = new Set(['light'])
    observers[0]?.notify()
    expect(heard).toEqual(['light'])

    stop()
    expect(observers).toHaveLength(0)
  })

  it('is what the chart theme goes by', () => {
    const source = readFileSync(
      new URL('../use-chart-theme.ts', import.meta.url),
      'utf8',
    )
    expect(source).toContain('usePaintedMode()')
    expect(source).not.toContain('next-themes')
  })
})
