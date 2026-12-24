// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A price move, the way a list prints it.
 *
 * Rounded before anything else looks at it: a move of -0.004% prints as
 * "0.00%", so it must not carry a minus or a red with it.
 */
const rounded = (percent: number, digits: number) =>
  Number(percent.toFixed(digits)) || 0

/** `+1.24%`, `-0.30%`, `0.00%`. */
export function formatMove(percent: number, digits = 2): string {
  const shown = rounded(percent, digits)
  return `${shown > 0 ? '+' : ''}${shown.toFixed(digits)}%`
}

/** The money colour of that text. No move has none. */
export function moveClass(percent: number, digits = 2): string {
  const shown = rounded(percent, digits)
  return shown > 0
    ? 'text-up'
    : shown < 0
      ? 'text-down'
      : 'text-muted-foreground'
}

/**
 * The colour of a trend line beside that text. The line covers the same day but
 * not the same minutes, and the two must not say opposite things.
 */
export function moveTone(
  percent: number | null | undefined,
): 'auto' | 'up' | 'down' {
  if (percent === null || percent === undefined || percent === 0) return 'auto'
  return percent > 0 ? 'up' : 'down'
}
