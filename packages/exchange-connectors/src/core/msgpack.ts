// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * MessagePack, for signing: an exchange packs what it was sent and compares the
 * two, so every value has exactly one right form, the shortest. Only what an
 * order is made of: text, whole numbers, yes and no, nothing, lists, records.
 * https://github.com/msgpack/msgpack/blob/master/spec.md
 */

export type Packable =
  | string
  | number
  | boolean
  | null
  | Array<Packable>
  | { [name: string]: Packable }

export function pack(value: Packable): Uint8Array {
  const bytes: Array<number> = []
  const number = (at: number, size: 1 | 2 | 4 | 8) => {
    const view = new DataView(new ArrayBuffer(8))
    view.setBigUint64(0, BigInt(at))
    bytes.push(...new Uint8Array(view.buffer).slice(8 - size))
  }
  /** How many follow: in the first byte when it fits, else after it. */
  const count = (
    many: number,
    short: { room: number; mark: number },
    longer: { 8?: number; 16: number; 32: number },
  ) => {
    if (many < short.room) bytes.push(short.mark | many)
    else if (longer[8] !== undefined && many < 0x100) {
      bytes.push(longer[8], many)
    } else if (many < 0x10000) {
      bytes.push(longer[16])
      number(many, 2)
    } else {
      bytes.push(longer[32])
      number(many, 4)
    }
  }
  const add = (each: Packable): void => {
    if (each === null) bytes.push(0xc0)
    else if (typeof each === 'boolean') bytes.push(each ? 0xc3 : 0xc2)
    else if (typeof each === 'number') {
      if (!Number.isSafeInteger(each) || each < 0) {
        throw new Error(`Cannot be packed: ${each}`)
      }
      if (each < 0x80) bytes.push(each)
      else if (each < 0x100) bytes.push(0xcc, each)
      else if (each < 0x10000) {
        bytes.push(0xcd)
        number(each, 2)
      } else if (each < 0x100000000) {
        bytes.push(0xce)
        number(each, 4)
      } else {
        bytes.push(0xcf)
        number(each, 8)
      }
    } else if (typeof each === 'string') {
      const text = new TextEncoder().encode(each)
      count(
        text.length,
        { room: 32, mark: 0xa0 },
        { 8: 0xd9, 16: 0xda, 32: 0xdb },
      )
      bytes.push(...text)
    } else if (Array.isArray(each)) {
      count(each.length, { room: 16, mark: 0x90 }, { 16: 0xdc, 32: 0xdd })
      each.forEach(add)
    } else {
      const entries = Object.entries(each)
      count(entries.length, { room: 16, mark: 0x80 }, { 16: 0xde, 32: 0xdf })
      for (const [name, inside] of entries) {
        add(name)
        add(inside)
      }
    }
  }
  add(value)
  return new Uint8Array(bytes)
}
