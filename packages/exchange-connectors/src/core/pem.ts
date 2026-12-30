// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Private keys as exchanges hand them out: a text between two dashed lines. */

import { fromBase64 } from './hmac'

/**
 * What is in it, as it was pasted: with its line breaks, without them, or with
 * "\n" spelled out, as it is in a file of settings. Null when it is no such text.
 */
export function readPem(text: string): Uint8Array | null {
  try {
    return fromBase64(
      text.replace(/-----[^-]+-----/g, '').replace(/\\[nr]|[\s"',]/g, ''),
    )
  } catch {
    return null
  }
}

/** Where these bytes stand one after the other. -1 when they do not. */
export const placeOf = (all: Uint8Array, some: Array<number>): number =>
  all.findIndex((_, from) => some.every((byte, i) => all[from + i] === byte))

/** So many bytes, right behind these. */
export function bytesAfter(
  all: Uint8Array,
  before: Array<number>,
  count: number,
): Uint8Array | null {
  const at = placeOf(all, before)
  const from = at + before.length
  const found = all.slice(from, from + count)
  return at >= 0 && found.length === count ? found : null
}

/** What comes right before the 32 bytes of an Ed25519 key. */
export const BEFORE_ED25519 = [0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]
/** The name of RSA, which a PEM has in it unless its first line says it. */
const RSA = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01]

/** One value with its kind and its length in front, as such files are made. */
function wrapped(kind: number, value: Array<number>): Array<number> {
  const { length } = value
  const size: Array<number> =
    length < 0x80
      ? [length]
      : length < 0x100
        ? [0x81, length]
        : [0x82, length >> 8, length & 0xff]
  return [kind, ...size, ...value]
}

const LIST = 0x30
const NUMBER = 0x02
const BYTES = 0x04
const NAME = 0x06
const NOTHING = 0x05

/**
 * An RSA key in the one form a browser takes (PKCS #8). The older form is only
 * the numbers, without saying what they are.
 */
export function rsaIn(bytes: Uint8Array): Uint8Array | null {
  // Both begin with a version of 0, which the public half has not.
  const version = placeOf(bytes.slice(0, 8), [NUMBER, 0x01, 0x00])
  if (bytes[0] !== LIST || version < 0) return null
  const next = bytes.slice(version + 3)
  if (next[0] === LIST)
    return placeOf(next.slice(0, 16), RSA) > 0 ? bytes : null
  // The first of nine big numbers.
  if (next[0] !== NUMBER || next[1] !== 0x82) return null
  return Uint8Array.from(
    wrapped(LIST, [
      ...wrapped(NUMBER, [0]),
      ...wrapped(LIST, [...wrapped(NAME, RSA), NOTHING, 0]),
      ...wrapped(BYTES, [...bytes]),
    ]),
  )
}
