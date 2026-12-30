// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Reads a message of an exchange that packs them as Protocol Buffers.
 *
 * Such a message has no names in it, only the number of each field, and which
 * number means what is in the exchange's own description. A file asks for the
 * numbers it needs, and what it does not ask for is skipped: an exchange may add
 * a field any day.
 */

/** A number, or the bytes of a text or of another message. */
type Value = number | Uint8Array

/** How a value is written down. */
const NUMBER = 0
const EIGHT_BYTES = 1
const BYTES = 2
const FOUR_BYTES = 5

const utf8 = new TextDecoder('utf-8', { fatal: true })

export class Packed {
  private readonly fields = new Map<number, Array<Value>>()

  constructor(bytes: Uint8Array) {
    let at = 0
    const take = (length: number): Uint8Array => {
      const from = at
      at += length
      if (length < 0 || at > bytes.length) {
        throw new Error('This message is cut off')
      }
      return bytes.subarray(from, at)
    }
    const number = (): number => {
      let value = 0n
      for (let shift = 0n; shift < 70n; shift += 7n) {
        const [byte] = take(1)
        value |= BigInt(byte & 0x7f) << shift
        if (byte < 0x80) return Number(BigInt.asIntN(64, value))
      }
      throw new Error('This message has a number that never ends')
    }
    while (at < bytes.length) {
      const head = number()
      const field = Math.floor(head / 8)
      const how = head % 8
      if (field < 1)
        throw new Error('This message has a field without a number')
      if (how === EIGHT_BYTES || how === FOUR_BYTES) {
        // Numbers with a fraction. No exchange here has said a price that way.
        take(how === EIGHT_BYTES ? 8 : 4)
        continue
      }
      if (how !== NUMBER && how !== BYTES) {
        throw new Error(`This message has something of an unknown kind, ${how}`)
      }
      const value = how === NUMBER ? number() : take(number())
      const there = this.fields.get(field)
      if (there) there.push(value)
      else this.fields.set(field, [value])
    }
  }

  /** What was left out is empty: a text of nothing is not sent at all. */
  text(field: number): string {
    const value = this.last(field)
    return value instanceof Uint8Array ? utf8.decode(value) : ''
  }

  /** 0 when it was left out, which is how a 0 is sent. */
  number(field: number): number {
    const value = this.last(field)
    return typeof value === 'number' ? value : 0
  }

  has(field: number): boolean {
    return this.fields.has(field)
  }

  /** All the messages in this field, in order. */
  each(field: number): Array<Packed> {
    return (this.fields.get(field) ?? []).flatMap((value) =>
      value instanceof Uint8Array ? [new Packed(value)] : [],
    )
  }

  /** The message in this field, or null. */
  one(field: number): Packed | null {
    return this.each(field).at(-1) ?? null
  }

  /** The last one counts when something is there twice. */
  private last(field: number): Value | undefined {
    return this.fields.get(field)?.at(-1)
  }
}
