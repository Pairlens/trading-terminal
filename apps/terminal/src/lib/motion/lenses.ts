// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Where the glasses of `bust-look.webp` are, in the picture's own pixels. */

export type Spot = readonly [x: number, y: number]

export const BUST_SIZE = 1100

/** The head is tilted this much, in radians. */
export const LENS_TILT = (6.5 * Math.PI) / 180

/** The outline of each lens, the near one first. */
export const LENSES: ReadonlyArray<ReadonlyArray<Spot>> = [
  // prettier-ignore
  [[514, 308], [520, 300], [530, 293], [545, 290], [565, 290], [585, 291],
    [605, 296], [620, 301], [630, 308], [634, 318], [634, 330], [630, 345],
    [625, 360], [620, 375], [612, 385], [600, 391], [585, 394], [570, 394],
    [550, 391], [535, 385], [525, 375], [519, 360], [514, 345], [511, 328]],
  // prettier-ignore
  [[690, 330], [697, 321], [710, 317], [725, 315], [745, 317], [765, 321],
    [780, 328], [788, 340], [790, 358], [788, 377], [782, 393], [772, 406],
    [760, 413], [748, 416], [735, 413], [720, 406], [707, 394], [698, 378],
    [692, 360], [689, 343]],
]

/** The middle of the box around a lens. */
export function lensMiddle(lens: ReadonlyArray<Spot>): Spot {
  const middle = (axis: 0 | 1) => {
    const at = lens.map((point) => point[axis])
    return (Math.min(...at) + Math.max(...at)) / 2
  }
  return [middle(0), middle(1)]
}
