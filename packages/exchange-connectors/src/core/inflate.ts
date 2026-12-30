// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Unpacks DEFLATE (RFC 1951) in one go. Browsers have it built in, but only as
 * a stream that answers later, and frames of an order book have to be read in
 * the order they came.
 */

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67,
  83, 99, 115, 131, 163, 195, 227, 258,
]
const LENGTH_BITS = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5,
  5, 5, 0,
]
const DISTANCE_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769,
  1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
]
const DISTANCE_BITS = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11,
  11, 12, 12, 13, 13,
]
/** The order in which the lengths of the length codes are written down. */
const CODE_ORDER = [
  16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
]

/** How many codes there are of each length, and the symbols in code order. */
type Codes = { counts: Uint16Array; symbols: Uint16Array }

function codesFrom(lengths: Uint8Array): Codes {
  const counts = new Uint16Array(16)
  for (const length of lengths) counts[length]++
  counts[0] = 0
  const next = new Uint16Array(16)
  for (let i = 1; i < 16; i++) next[i] = next[i - 1] + counts[i - 1]
  const symbols = new Uint16Array(lengths.length)
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] !== 0) symbols[next[lengths[i]]++] = i
  }
  return { counts, symbols }
}

let fixed: { literals: Codes; distances: Codes } | null = null

function fixedCodes(): { literals: Codes; distances: Codes } {
  if (!fixed) {
    const lengths = new Uint8Array(288)
    lengths.fill(8, 0, 144)
    lengths.fill(9, 144, 256)
    lengths.fill(7, 256, 280)
    lengths.fill(8, 280, 288)
    fixed = {
      literals: codesFrom(lengths),
      distances: codesFrom(new Uint8Array(30).fill(5)),
    }
  }
  return fixed
}

/** `most` stops a small frame from filling the memory. */
export function inflate(packed: Uint8Array, most = 32 << 20): Uint8Array {
  let out = new Uint8Array(Math.max(1024, packed.length * 4))
  let size = 0
  let at = 0
  let held = 0
  let heldBits = 0

  const bits = (count: number): number => {
    while (heldBits < count) {
      if (at >= packed.length) throw new Error('The packed frame is cut off')
      held |= packed[at++] << heldBits
      heldBits += 8
    }
    const value = held & ((1 << count) - 1)
    held >>>= count
    heldBits -= count
    return value
  }

  const symbol = (codes: Codes): number => {
    let code = 0
    let first = 0
    let index = 0
    for (let length = 1; length < 16; length++) {
      code |= bits(1)
      const count = codes.counts[length]
      if (code - count < first) return codes.symbols[index + (code - first)]
      index += count
      first = (first + count) << 1
      code <<= 1
    }
    throw new Error('The packed frame has a code nobody defined')
  }

  const room = (more: number): void => {
    if (size + more > most) throw new Error('The packed frame is too large')
    if (size + more <= out.length) return
    const larger = new Uint8Array(Math.max(out.length * 2, size + more))
    larger.set(out)
    out = larger
  }

  for (let last = false; !last;) {
    last = bits(1) === 1
    const kind = bits(2)
    if (kind === 0) {
      held = 0
      heldBits = 0
      const length = packed[at] | (packed[at + 1] << 8)
      at += 4
      if (at + length > packed.length) {
        throw new Error('The packed frame is cut off')
      }
      room(length)
      out.set(packed.subarray(at, at + length), size)
      size += length
      at += length
      continue
    }
    if (kind === 3) throw new Error('The packed frame has an unknown block')

    let { literals, distances } = fixedCodes()
    if (kind === 2) {
      const literalCount = bits(5) + 257
      const distanceCount = bits(5) + 1
      const codeCount = bits(4) + 4
      const codeLengths = new Uint8Array(19)
      for (let i = 0; i < codeCount; i++) codeLengths[CODE_ORDER[i]] = bits(3)
      const codes = codesFrom(codeLengths)
      const lengths = new Uint8Array(literalCount + distanceCount)
      for (let i = 0; i < lengths.length;) {
        const value = symbol(codes)
        if (value < 16) {
          lengths[i++] = value
          continue
        }
        const repeated = value === 16 && i > 0 ? lengths[i - 1] : 0
        let times =
          value === 16 ? 3 + bits(2) : value === 17 ? 3 + bits(3) : 11 + bits(7)
        while (times-- > 0 && i < lengths.length) lengths[i++] = repeated
      }
      literals = codesFrom(lengths.subarray(0, literalCount))
      distances = codesFrom(lengths.subarray(literalCount))
    }

    for (;;) {
      const value = symbol(literals)
      if (value === 256) break
      if (value < 256) {
        room(1)
        out[size++] = value
        continue
      }
      const length = LENGTH_BASE[value - 257] + bits(LENGTH_BITS[value - 257])
      const step = symbol(distances)
      const back = DISTANCE_BASE[step] + bits(DISTANCE_BITS[step])
      if (!(back <= size)) throw new Error('The packed frame points outside')
      room(length)
      for (let i = 0; i < length; i++, size++) out[size] = out[size - back]
    }
  }
  return out.subarray(0, size)
}

const text = new TextDecoder()

export const isGzip = (bytes: Uint8Array): boolean =>
  bytes[0] === 0x1f && bytes[1] === 0x8b

/** What may stand between the head of a gzip file (RFC 1952) and its bytes. */
const HAS_EXTRA = 4
const HAS_NAME = 8
const HAS_COMMENT = 16
const HAS_CHECK = 2

export function gunzip(file: Uint8Array): Uint8Array {
  const flags = file[3]
  let at = 10
  if (flags & HAS_EXTRA) at += 2 + (file[at] | (file[at + 1] << 8))
  for (const words of [HAS_NAME, HAS_COMMENT]) {
    if (flags & words) at = file.indexOf(0, at) + 1
  }
  if (flags & HAS_CHECK) at += 2
  return inflate(file.subarray(at))
}

/** Text that was packed and then written as base64, the way it travels in JSON. */
export function unpackText(base64: string): string {
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return text.decode(inflate(bytes))
}
