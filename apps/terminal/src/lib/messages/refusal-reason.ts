// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Why a venue refused an order, in the venue's own words.
 *
 * Our own exchanges say a sentence. A connector from the store may hand over
 * the exchange's name and the whole answer behind it: `okx {"code":"1",
 * "data":[{"sCode":"51008","sMsg":"Insufficient USDT balance in account"}],
 * "msg":"All operations failed"}`. The sentence a trader needs is in there
 * somewhere, one venue's spelling away. This finds it and keeps the venue's
 * code, which is what its help pages are searched by. An answer it cannot read
 * is shown as it came: an ugly reason beats none.
 */

type Found = { text: string; code: string }

/** Where venues put the sentence, most specific spelling first. */
const TEXT_KEYS = [
  'sMsg',
  'preview_failure_reason',
  'retMsg',
  'err-msg',
  'errorMessage',
  'message',
  'msg',
  'error_details',
  'error',
] as const

const CODE_KEYS = [
  'sCode',
  'retCode',
  'err-code',
  'errorCode',
  'label',
  'code',
] as const

/** The wrappers a venue nests the real answer in, looked into first. */
const INNER_KEYS = ['data', 'error_response', 'error', 'result'] as const

const EMPTY = /^(|ok|success|true|false|null|none|0)$/i

function say(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  const text = String(value).trim()
  return EMPTY.test(text) ? '' : text
}

function look(node: unknown, depth = 0): Found | null {
  if (depth > 4 || node === null || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    // Bitfinex answers ["error", 10001, "Invalid order: not enough balance"].
    if (node[0] === 'error' && say(node[2])) {
      return { text: say(node[2]), code: say(node[1]) }
    }
    // Kraken answers a list of strings.
    const line = say(node[0])
    return line ? { text: line, code: '' } : look(node[0], depth + 1)
  }
  const answer = node as Record<string, unknown>
  for (const key of INNER_KEYS) {
    const inner = look(answer[key], depth + 1)
    if (inner) return inner
  }
  const text = TEXT_KEYS.map((key) => say(answer[key])).find(Boolean)
  if (!text) return null
  return {
    text,
    code: CODE_KEYS.map((key) => say(answer[key])).find(Boolean) ?? '',
  }
}

/** The end of the JSON that starts at `from`, or -1 when it never closes. */
function closeOf(text: string, from: number): number {
  let depth = 0
  let quoted = false
  for (let i = from; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '\\') i++
      else if (char === '"') quoted = false
    } else if (char === '"') quoted = true
    else if (char === '{' || char === '[') depth++
    else if (char === '}' || char === ']') {
      depth--
      if (depth === 0) return i + 1
    }
  }
  return -1
}

export function refusalReason(detail: string): string {
  const start = detail.search(/[{[]/)
  if (start === -1) return detail
  const end = closeOf(detail, start)
  if (end === -1) return detail
  let answer: unknown
  try {
    answer = JSON.parse(detail.slice(start, end))
  } catch {
    return detail
  }
  const found = look(answer)
  if (!found) return detail
  // Kraken files its reasons under a class: "EOrder:Insufficient funds".
  const text = found.text.replace(/^E[A-Z][A-Za-z]+:/, '').replace(/\.$/, '')
  const said = text.charAt(0).toUpperCase() + text.slice(1)
  const code =
    found.code && !text.includes(found.code) ? ` (${found.code})` : ''
  // Some add advice after the answer. That part is already prose.
  const rest = detail.slice(end).replace(/^[;,.\s]+/, '')
  return rest ? `${said}${code}. ${rest}` : `${said}${code}`
}
