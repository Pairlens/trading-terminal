// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The day an article was last changed. It imports nothing, because
// astro.config.mjs reads it too, for the sitemap.

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** "22 DEC 2026", as the files write it, said in full. */
export function longDate(updated: string): string {
  const [day, short, year] = updated.split(' ')
  const month = MONTHS.find((name) =>
    name.toUpperCase().startsWith(short.toUpperCase()),
  )
  return `${Number(day)} ${month} ${year}`
}

/** "22 DEC 2026" for a machine: 2026-12-22. */
export function isoDate(updated: string): string {
  const [day, short, year] = updated.split(' ')
  const month = MONTHS.findIndex((name) =>
    name.toUpperCase().startsWith(short.toUpperCase()),
  )
  return `${year}-${String(month + 1).padStart(2, '0')}-${day.padStart(2, '0')}`
}

/** The day in the frontmatter of a file. */
export function updatedIn(source: string): string | undefined {
  const day = /^updated:\s*(\d{1,2} [A-Za-z]{3,} \d{4})\s*$/m.exec(source)
  return day ? isoDate(day[1]) : undefined
}
