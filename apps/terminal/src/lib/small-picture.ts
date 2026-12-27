// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A small copy of a picture somebody else made far too big, made on the device.
 *
 * Polymarket's event pictures are what its editors uploaded: 3000 by 4000
 * pixels for a square of 44. A browser keeps such a picture at full size for as
 * long as it is on the page (the list of open events came to 440 MB) and
 * unpacks it again while the list scrolls. So it is unpacked once here, drawn
 * small, and let go.
 *
 * Drawn and never read back: the venue sends no CORS header, and a canvas with
 * such a picture on it can be shown and nothing else.
 */

/** Fetched or unpacked at the same time. More and a fast scroll feels it. */
const AT_ONCE = 3
/** Copies kept, at some 70 KB each on a phone. */
const KEPT = 150

export type SmallCopy = { canvas: HTMLCanvasElement; px: number }

/** The part of a picture that fills a square, from its middle. */
export function middleSquare(
  width: number,
  height: number,
): { x: number; y: number; side: number } {
  const side = Math.min(width, height)
  return { x: (width - side) / 2, y: (height - side) / 2, side }
}

/** Runs a few at a time, the last one asked for first: that is what is on
 *  screen now, and the ones before it may have been scrolled past. */
export function lastFirst(atOnce: number) {
  const line: Array<() => Promise<unknown>> = []
  let running = 0
  const next = () => {
    if (running >= atOnce) return
    const job = line.pop()
    if (!job) return
    running += 1
    void job().finally(() => {
      running -= 1
      next()
    })
  }
  return function enter(job: () => Promise<unknown>): () => void {
    line.push(job)
    next()
    return () => {
      const at = line.indexOf(job)
      if (at !== -1) line.splice(at, 1)
    }
  }
}

const enter = lastFirst(AT_ONCE)
const copies = new Map<string, SmallCopy>()

export function keptCopy(src: string): SmallCopy | undefined {
  return copies.get(src)
}

function keep(src: string, copy: SmallCopy): void {
  copies.delete(src)
  copies.set(src, copy)
  if (copies.size > KEPT) copies.delete(copies.keys().next().value!)
}

/** What a small canvas is drawn with. The browser is told that it will be read,
 *  which it will not: that keeps a hundred of them off the graphics card, where
 *  each would be a surface of its own to move with every scroll. */
export function penFor(
  canvas: HTMLCanvasElement,
): CanvasRenderingContext2D | null {
  return canvas.getContext('2d', { willReadFrequently: true })
}

async function shrink(src: string, px: number): Promise<SmallCopy> {
  const picture = new Image()
  picture.decoding = 'async'
  picture.src = src
  await picture.decode()
  const { x, y, side } = middleSquare(
    picture.naturalWidth,
    picture.naturalHeight,
  )
  const canvas = document.createElement('canvas')
  canvas.width = px
  canvas.height = px
  const pen = penFor(canvas)
  if (!pen || side === 0) throw new Error('This picture cannot be drawn')
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(picture, x, y, side, side, 0, 0, px, px)
  return { canvas, px }
}

/**
 * Asks for a square copy of `px` device pixels. Answers at once when there is
 * one, with null when the picture cannot be had. Call what it returns when
 * nobody is waiting any more.
 */
export function askSmallCopy(
  src: string,
  px: number,
  then: (copy: SmallCopy | null) => void,
): () => void {
  const kept = copies.get(src)
  if (kept && kept.px >= px) {
    keep(src, kept)
    then(kept)
    return () => {}
  }
  let wanted = true
  const leave = enter(() =>
    shrink(src, px).then(
      (copy) => {
        keep(src, copy)
        if (wanted) then(copy)
      },
      () => {
        if (wanted) then(null)
      },
    ),
  )
  return () => {
    wanted = false
    leave()
  }
}
