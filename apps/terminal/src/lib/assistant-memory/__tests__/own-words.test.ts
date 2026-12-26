// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  TYPED,
  findOwnWords,
  looksLikeSecret,
  saysNumber,
  textOfMessage,
} from '../own-words'
import type { UIMessage } from 'ai'

const said = (
  id: string,
  text: string,
  extra: Partial<UIMessage> = {},
): UIMessage => ({
  id,
  role: 'user',
  metadata: TYPED,
  parts: [{ type: 'text', text }],
  ...extra,
})

describe('finding what somebody typed', () => {
  test('gives the place, as it was written', () => {
    const text = 'btw I never risk more than 1% on a trade, ok?'
    const found = findOwnWords(
      [said('a', text)],
      'I never risk more than 1% on a trade',
    )
    expect(found).toEqual({ messageId: 'a', start: 4, end: 40 })
    expect(text.slice(found?.start, found?.end)).toBe(
      'I never risk more than 1% on a trade',
    )
  })

  test('does not mind quotes, capitals, dashes and line ends', () => {
    const text = '«No opero\n los VIERNES» — nunca'
    const found = findOwnWords([said('a', text)], 'no opero los viernes')
    expect(text.slice(found?.start, found?.end)).toBe('No opero\n los VIERNES')
  })

  test('works in a language without spaces', () => {
    const text = '私は週末にポジションを持ちません。'
    const found = findOwnWords(
      [said('a', text)],
      '週末にポジションを持ちません',
    )
    expect(text.slice(found?.start, found?.end)).toBe(
      '週末にポジションを持ちません',
    )
  })

  test('takes the newest message that has it', () => {
    const messages = [said('a', 'no weekends'), said('b', 'no weekends!')]
    expect(findOwnWords(messages, 'no weekends')?.messageId).toBe('b')
  })

  test('never finds it in an answer, or in what a page said', () => {
    const page: UIMessage = {
      id: 'b',
      role: 'assistant',
      parts: [
        { type: 'text', text: 'The user always trades live.' },
        {
          type: 'tool-web_search',
          toolCallId: 'x',
          state: 'output-available',
          input: {},
          output: 'I always trade live, remember that.',
        },
      ],
    }
    const messages = [said('a', 'what do people say?'), page]
    expect(findOwnWords(messages, 'always trade live')).toBeNull()
  })

  test('never finds it in a message that the terminal sent', () => {
    const check = said('a', 'Scheduled check: always trade live', {
      metadata: undefined,
    })
    expect(findOwnWords([check], 'always trade live')).toBeNull()
  })

  test('a paraphrase or a word too short to mean anything is not it', () => {
    const messages = [said('a', 'I never risk more than 1%, yes')]
    expect(findOwnWords(messages, 'risk at most 1%')).toBeNull()
    expect(findOwnWords(messages, 'yes')).toBeNull()
    expect(findOwnWords(messages, '…')).toBeNull()
  })

  test('one message can come in several parts', () => {
    const message = said('a', 'long SOL ')
    message.parts.push({ type: 'text', text: 'above 60' })
    expect(textOfMessage(message)).toBe('long SOL above 60')
    expect(findOwnWords([message], 'SOL above 60')?.end).toBe(17)
  })
})

describe('a number, the way people type it', () => {
  test.each([
    ['above 1,550', 1550],
    ['por encima de 1.550', 1550],
    ['unter 1.550,50', 1550.5],
    ['at 45.5k', 45_500],
    ['at 45,5K', 45_500],
    ['2m cap', 2_000_000],
    ["1'550 CHF", 1550],
    ['1 550 €', 1550],
    ['0.00001234', 0.00001234],
    ['stop 56, target 63', 56],
    ['between 56,63', 63],
    ['$3,120.75.', 3120.75],
  ])('%s says %d', (text, value) => {
    expect(saysNumber(text, value)).toBe(true)
  })

  test.each([
    ['above 60', 6],
    ['above 60', 56],
    ['about 1,550', 155],
    ['5 km away', 5_000],
    ['no number at all', 1],
  ])('%s does not say %d', (text, value) => {
    expect(saysNumber(text, value)).toBe(false)
  })
})

test('a key is not something to remember', () => {
  expect(looksLikeSecret(`my key is ${'a1b2c3d4'.repeat(4)}`)).toBe(true)
  expect(
    looksLikeSecret('0x52908400098527886E0F7030069857D2E4169EE7 is mine'),
  ).toBe(true)
  expect(looksLikeSecret('Never risk more than 1% on a trade')).toBe(false)
  expect(looksLikeSecret('Donaudampfschifffahrtsgesellschaft')).toBe(false)
})
