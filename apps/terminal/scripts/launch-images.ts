// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// The picture an iPhone shows from the tap on the icon until the page is there.
//
// Starting its web view takes an iPhone a second or more, and nothing of ours
// can run in that time: without a picture the screen is black. It takes one
// that was made for exactly this screen, in its own pixels, and ignores every
// other, so there is one per size. `draw-launch-images.ts` draws them out of
// the outline the page itself starts with, so the page takes over in the same
// place.
import { createHash } from 'node:crypto'

export type Iphone = {
  /** In points, held upright. */
  width: number
  height: number
  /** Pixels to a point. */
  scale: number
  /** What the clock and the line at the bottom take. */
  top: number
  bottom: number
}

/**
 * Every iPhone that gets iOS 17 or newer. Two that share a size share the
 * picture, and then the insets lie between theirs: 44 and 50 for the 11 Pro and
 * the minis.
 */
export const IPHONES: Array<Iphone> = [
  // SE
  { width: 375, height: 667, scale: 2, top: 20, bottom: 0 },
  // 11 Pro, 12 mini, 13 mini
  { width: 375, height: 812, scale: 3, top: 47, bottom: 34 },
  // 12, 13, 14, 16e, 17e
  { width: 390, height: 844, scale: 3, top: 47, bottom: 34 },
  // 14 Pro, 15, 15 Pro, 16
  { width: 393, height: 852, scale: 3, top: 59, bottom: 34 },
  // 16 Pro, 17, 17 Pro, 18 Pro
  { width: 402, height: 874, scale: 3, top: 62, bottom: 34 },
  // XR, 11
  { width: 414, height: 896, scale: 2, top: 48, bottom: 34 },
  // XS Max, 11 Pro Max
  { width: 414, height: 896, scale: 3, top: 44, bottom: 34 },
  // Air
  { width: 420, height: 912, scale: 3, top: 68, bottom: 34 },
  // 12 Pro Max, 13 Pro Max, 14 Plus
  { width: 428, height: 926, scale: 3, top: 47, bottom: 34 },
  // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  { width: 430, height: 932, scale: 3, top: 59, bottom: 34 },
  // 16 Pro Max, 17 Pro Max, 18 Pro Max
  { width: 440, height: 956, scale: 3, top: 62, bottom: 34 },
]

/** Where it lies under `public/`. */
export const launchImage = ({ width, height, scale }: Iphone): string =>
  `launch/${width}x${height}-${scale}x.png`

/** The outline they were drawn from, see `outlineMark`. */
export const LAUNCH_MARK = 'launch/drawn-from.txt'

/**
 * Tells one outline from another. The words are left out, because the pictures
 * have none: they are the same in every language.
 */
export function outlineMark(outline: string): string {
  const shapes = outline.replace(/>[^<]+</g, '><')
  return createHash('sha256').update(shapes).digest('hex').slice(0, 16)
}

/**
 * What goes into the head. iOS looks at a picture only when the page also says
 * the old way that it can be an app, whatever the manifest says. The second
 * name is the one Chrome asks for next to it.
 */
export function launchLinks(): string {
  const metas = ['apple-mobile-web-app-capable', 'mobile-web-app-capable']
    .map((name) => `<meta name="${name}" content="yes"/>`)
    .join('')
  const links = IPHONES.map((phone) => {
    const media = [
      `(device-width: ${phone.width}px)`,
      `(device-height: ${phone.height}px)`,
      `(-webkit-device-pixel-ratio: ${phone.scale})`,
      '(orientation: portrait)',
    ].join(' and ')
    return `<link rel="apple-touch-startup-image" media="${media}" href="/${launchImage(phone)}"/>`
  })
  return metas + links.join('')
}
