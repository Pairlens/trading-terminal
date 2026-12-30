// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Packs a message the way an exchange would, for the tests that need one. */

type Field = string | number | Uint8Array

function number(value: number | bigint): Array<number> {
  let rest = BigInt.asUintN(64, BigInt(value))
  const bytes: Array<number> = []
  do {
    const more = rest > 0x7fn
    bytes.push(Number(rest & 0x7fn) | (more ? 0x80 : 0))
    rest >>= 7n
  } while (rest > 0n)
  return bytes
}

export function pack(
  ...fields: Array<[number: number, value: Field]>
): Uint8Array {
  return Uint8Array.from(
    fields.flatMap(([field, value]) => {
      if (typeof value === 'number') {
        return [...number(field * 8), ...number(value)]
      }
      const bytes =
        typeof value === 'string' ? new TextEncoder().encode(value) : value
      return [...number(field * 8 + 2), ...number(bytes.length), ...bytes]
    }),
  )
}

/** The way a socket hands them over. */
export const asSent = (bytes: Uint8Array): ArrayBuffer =>
  Uint8Array.from(bytes).buffer

export const fromText = (base64: string): ArrayBuffer =>
  asSent(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)))
