// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// How wide a name is, so that the first screen can set it as large as it fits
// without measuring anything in the browser. The numbers are the advance widths
// of Space Grotesk at 700, in thousandths of its size.

const GROUPS: ReadonlyArray<[letters: string, width: number]> = [
  [" .,:;'", 294],
  ['Iijl|', 266],
  ['frt()-', 425],
  ['sz1', 518],
  ['EFLvZJ', 560],
  ['aeck7', 577],
  ['T5xP8S$', 602],
  ['ohnu3904VY6AR2', 625],
  ['bdgpqCXUKB', 645],
  ['GDHOQN', 670],
  ['wmMW', 855],
]
const TRACKING = -0.065

const widthOf = (letter: string) =>
  (GROUPS.find(([letters]) => letters.includes(letter))?.[1] ?? 640) / 1000

/** The width of one line at a size of 1. */
export const lineWidth = (text: string): number =>
  [...text].reduce((sum, letter) => sum + widthOf(letter) + TRACKING, 0)

/** A long name of several words breaks where the longer line is shortest. */
export function linesOf(name: string): ReadonlyArray<string> {
  const words = name.split(' ')
  if (words.length < 2 || name.length < 9) return [name]
  const breaks = words
    .slice(1)
    .map((_, at) => [
      words.slice(0, at + 1).join(' '),
      words.slice(at + 1).join(' '),
    ])
  const longest = (lines: ReadonlyArray<string>) =>
    Math.max(...lines.map(lineWidth))
  return breaks.sort((a, b) => longest(a) - longest(b))[0]
}
