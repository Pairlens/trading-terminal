// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * SVG paths for a remote line or area chart.
 *
 * A `null` value is a gap: the plugin says it has no number for that point,
 * and joining its neighbours would draw one it never sent. So every run of
 * values is its own subpath, and a value alone between two gaps is a
 * zero-length segment, which a round line cap paints as a dot.
 */
export function linePaths(
  values: ReadonlyArray<number | null>,
  x: (i: number) => number,
  y: (v: number) => number,
  height: number,
): { line: string; fill: string } {
  let line = ''
  let fill = ''
  let run: Array<{ x: string; y: string }> = []

  const flush = () => {
    const [start, ...rest] = run
    run = []
    if (!start) return
    const path = `M${start.x},${start.y}${rest.map((p) => `L${p.x},${p.y}`).join('')}`
    const end = rest.at(-1)
    line += end ? path : `${path}h0`
    if (end) fill += `${path}L${end.x},${height}L${start.x},${height}Z`
  }

  values.forEach((v, i) => {
    if (v === null) flush()
    else run.push({ x: x(i).toFixed(2), y: y(v).toFixed(2) })
  })
  flush()
  return { line, fill }
}
