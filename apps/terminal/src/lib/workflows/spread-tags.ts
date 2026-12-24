// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Labels at their prices, moved apart where two prices are too close to read.
 *
 * Runs of labels that would touch become one block, and a block sits as near
 * to where its labels wanted to be as the edges allow.
 */
export function spreadTags(
  wanted: ReadonlyArray<number>,
  gap: number,
  height: number,
): Array<number> {
  const edge = gap / 2
  const order = wanted
    .map((at, index) => ({ at, index }))
    .sort((a, b) => a.at - b.at)
  type Block = { items: Array<number>; middle: number }
  const settle = (block: Block): Block => {
    const half = ((block.items.length - 1) * gap) / 2
    const low = edge + half
    const high = height - edge - half
    return {
      ...block,
      middle:
        low > high ? height / 2 : Math.max(low, Math.min(high, block.middle)),
    }
  }
  const blocks: Array<Block> = []
  for (const { at, index } of order) {
    let block = settle({ items: [index], middle: at })
    let before = blocks.at(-1)
    while (before) {
      const room =
        ((before.items.length - 1) / 2 + (block.items.length - 1) / 2 + 1) * gap
      if (block.middle - before.middle >= room) break
      blocks.pop()
      const items = [...before.items, ...block.items]
      block = settle({
        items,
        middle:
          items.reduce(
            (sum, item, place) =>
              sum + wanted[item] - (place - (items.length - 1) / 2) * gap,
            0,
          ) / items.length,
      })
      before = blocks.at(-1)
    }
    blocks.push(block)
  }
  const spots = Array.from(wanted)
  for (const { items, middle } of blocks)
    items.forEach((item, place) => {
      spots[item] = middle + (place - (items.length - 1) / 2) * gap
    })
  return spots
}
