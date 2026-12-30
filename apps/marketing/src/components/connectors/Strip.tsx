// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The last ten seconds of the line, message by message: a tick for a change, as
// high as it is long, a block for a whole book, and nothing where nothing came.
import { useEffect, useRef } from 'react'
import type { Passed } from './useRepair'
import type { RefObject } from 'react'

const SPAN_MS = 10_000

export function Strip({
  passed,
  running,
  isBroken,
}: {
  passed: RefObject<Array<Passed>>
  running: boolean
  isBroken: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const pen = canvas.current?.getContext('2d')
    if (!canvas.current || !pen || !running) return
    const sheet = canvas.current
    const style = getComputedStyle(sheet)
    const colour = (name: string) => style.getPropertyValue(name).trim()
    const change = colour('--field-cyan')
    const whole = colour('--field-gold')
    const gone = colour('--field-orange')
    const rest = colour('--foreground')

    let frame: number
    const draw = () => {
      const { clientWidth: wide, clientHeight: high } = sheet
      const scale = Math.min(devicePixelRatio, 2)
      if (sheet.width !== Math.round(wide * scale)) {
        sheet.width = Math.round(wide * scale)
        sheet.height = Math.round(high * scale)
      }
      pen.setTransform(scale, 0, 0, scale, 0, 0)
      pen.clearRect(0, 0, wide, high)
      const now = performance.now()
      const xOf = (when: number) => wide - 6 - ((now - when) / SPAN_MS) * wide
      const floor = high - 2

      // Where the line was gone.
      let from: number | null = null
      const holes: Array<[number, number]> = []
      for (const { when, what } of passed.current) {
        if (what === 'cut' || what === 'lost' || what === 'asleep')
          from ??= when
        if (what === 'whole' && from !== null) {
          holes.push([from, when])
          from = null
        }
      }
      if (from !== null) holes.push([from, now])

      pen.fillStyle = rest
      pen.globalAlpha = 0.28
      pen.fillRect(0, floor, wide, 2)
      pen.globalAlpha = 1
      pen.fillStyle = gone
      for (const [start, end] of holes)
        pen.fillRect(
          xOf(start),
          floor - 4,
          Math.max(xOf(end) - xOf(start), 3),
          6,
        )

      for (const { when, what, levels } of passed.current) {
        const x = xOf(when)
        if (x < -12) continue
        if (what === 'change') {
          const tall = Math.min(8 + Math.log2(levels + 1) * 9, high * 0.7)
          pen.fillStyle = change
          pen.fillRect(x - 1.5, floor - tall - 6, 3, tall)
        } else if (what === 'whole') {
          pen.fillStyle = whole
          pen.fillRect(x - 5, 0, 10, floor - 6)
        }
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [running, passed])

  return (
    <div className="conn-strip">
      <canvas ref={canvas} aria-hidden="true" />
      <p>{isBroken ? 'Nothing arrives' : 'Every message, as it arrives'}</p>
    </div>
  )
}
