// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  CALLBACK_MARKER,
  REMOTE_ELEMENTS,
  checkIntent,
  checkProp,
  isRemoteElementName,
  readHttpsUrl,
  sanitizeCallbackArgs,
} from '../schema'
import type { PropSpec } from '../schema'

const value = (spec: PropSpec, v: unknown) => {
  const r = checkProp(spec, v)
  if (!r.ok) throw new Error(r.reason)
  return r.value
}
const rejects = (spec: PropSpec, v: unknown) => !checkProp(spec, v).ok

describe('element table', () => {
  test('only pl-* names, and no inherited keys count as elements', () => {
    for (const name of Object.keys(REMOTE_ELEMENTS)) {
      expect(name.startsWith('pl-')).toBe(true)
    }
    expect(isRemoteElementName('pl-stack')).toBe(true)
    expect(isRemoteElementName('div')).toBe(false)
    expect(isRemoteElementName('constructor')).toBe(false)
    expect(isRemoteElementName('__proto__')).toBe(false)
  })

  test('every callback prop is named handle*', () => {
    for (const spec of Object.values(REMOTE_ELEMENTS)) {
      for (const [prop, p] of Object.entries(spec.props)) {
        if (p.kind === 'callback') expect(prop.startsWith('handle')).toBe(true)
        // Preact wires on* props as DOM listeners; none may be declared.
        expect(prop.startsWith('on')).toBe(false)
      }
    }
  })
})

describe('checkProp', () => {
  test('null and undefined mean unset', () => {
    expect(value({ kind: 'string', max: 3 }, null)).toBeUndefined()
    expect(value({ kind: 'callback' }, undefined)).toBeUndefined()
  })

  test('enums and booleans are exact', () => {
    const spec: PropSpec = { kind: 'enum', values: ['a', 'b'] }
    expect(value(spec, 'a')).toBe('a')
    expect(rejects(spec, 'c')).toBe(true)
    expect(rejects(spec, 1)).toBe(true)
    expect(rejects({ kind: 'boolean' }, 'true')).toBe(true)
  })

  test('strings are cut, numbers clamped and finite', () => {
    expect(value({ kind: 'string', max: 3 }, 'abcdef')).toBe('abc')
    const n: PropSpec = { kind: 'number', min: 0, max: 10, integer: true }
    expect(value(n, 42)).toBe(10)
    expect(value(n, -1)).toBe(0)
    expect(rejects(n, 1.5)).toBe(true)
    expect(rejects(n, Number.NaN)).toBe(true)
    expect(rejects(n, Number.POSITIVE_INFINITY)).toBe(true)
    expect(rejects(n, '3')).toBe(true)
  })

  test('callbacks must be a plain marker object with a safe id', () => {
    const spec: PropSpec = { kind: 'callback' }
    expect(value(spec, { [CALLBACK_MARKER]: '12:handlePress' })).toEqual({
      callbackId: '12:handlePress',
    })
    expect(rejects(spec, () => 1)).toBe(true)
    expect(rejects(spec, { [CALLBACK_MARKER]: 'a b' })).toBe(true)
    expect(rejects(spec, { [CALLBACK_MARKER]: 'x'.repeat(65) })).toBe(true)
    class Fake {
      [CALLBACK_MARKER] = 'ok'
    }
    expect(rejects(spec, new Fake())).toBe(true)
  })

  test('urls must be https without credentials', () => {
    expect(readHttpsUrl('https://example.com/a?b=1')).toBe(
      'https://example.com/a?b=1',
    )
    expect(readHttpsUrl('http://example.com')).toBeNull()
    expect(readHttpsUrl('javascript:alert(1)')).toBeNull()
    expect(readHttpsUrl('data:text/html,hi')).toBeNull()
    expect(readHttpsUrl('https://user:pw@example.com')).toBeNull()
    expect(readHttpsUrl('/relative')).toBeNull()
    expect(rejects({ kind: 'https-url' }, 'file:///etc/passwd')).toBe(true)
  })

  test('pair keys are a narrow alphabet', () => {
    expect(value({ kind: 'pair-key' }, 'BTC-USDT')).toBe('BTC-USDT')
    expect(value({ kind: 'pair-key' }, 'okx:BTC-USDT-USDT')).toBe(
      'okx:BTC-USDT-USDT',
    )
    expect(rejects({ kind: 'pair-key' }, '../../accounts')).toBe(true)
    expect(rejects({ kind: 'pair-key' }, '/accounts')).toBe(true)
    expect(rejects({ kind: 'pair-key' }, 'BTC USDT')).toBe(true)
    expect(rejects({ kind: 'pair-key' }, '<script>')).toBe(true)
  })

  test('rows are rebuilt: safe keys, primitive cells, capped', () => {
    const spec: PropSpec = { kind: 'rows', max: 2, maxKeys: 2 }
    const rows = value(spec, [
      { a: 1, 'bad key': 2, b: { nested: true }, c: 'x' },
      Object.assign(Object.create({ inherited: 1 }) as object, { a: 1 }),
      { a: 3 },
    ]) as Array<Record<string, unknown>>
    expect(rows).toHaveLength(1)
    expect(Object.keys(rows[0])).toEqual(['a', 'b'])
    expect(rows[0]['b']).toBeNull()
    expect(Object.getPrototypeOf(rows[0])).toBeNull()
  })

  test('arrays are cut to their max', () => {
    const pts = value({ kind: 'points', max: 2 }, [
      { t: 1, v: 1 },
      { t: 2, v: Number.NaN },
      { t: 3, v: 3 },
    ])
    expect(pts).toEqual([
      { t: 1, v: 1 },
      { t: 2, v: null },
    ])
    const cols = value({ kind: 'columns', max: 5 }, [
      { key: 'price', label: 'Price', align: 'end', format: 'number' },
      { key: 'x;y', label: 'bad' },
      { key: 'z', align: 'nowhere' },
    ])
    expect(cols).toEqual([
      { key: 'price', label: 'Price', align: 'end', format: 'number' },
      { key: 'z', label: 'z', align: 'start', format: 'text' },
    ])
  })
})

describe('intents', () => {
  test('parses the three intents and rejects the rest', () => {
    expect(checkIntent({ type: 'open-pair', pair: 'ETH-USDT' })).toEqual({
      type: 'open-pair',
      pair: 'ETH-USDT',
    })
    expect(checkIntent({ type: 'open-url', url: 'http://x.com' })).toBeNull()
    expect(checkIntent({ type: 'notify', message: '' })).toBeNull()
    expect(
      checkIntent({ type: 'notify', message: 'hi', tone: 'evil' }),
    ).toEqual({ type: 'notify', message: 'hi', tone: 'default' })
    expect(checkIntent({ type: 'eval', code: '1' })).toBeNull()
    expect(checkIntent('open-pair')).toBeNull()
  })

  test('callback args are reduced to primitives', () => {
    const node = { nodeType: 1 }
    expect(sanitizeCallbackArgs(['a', 1, true, null, node, 5, 6])).toEqual([
      'a',
      1,
      true,
      null,
    ])
    expect(sanitizeCallbackArgs([node])).toEqual([null])
  })
})
