// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The colours a line can take, in the order they are handed out.
 *
 * The same eight in dark and in light: each carries ink text, so a line, its
 * name and its settings block can all be one colour. Green and red are not
 * here, because on a chart those two mean up and down.
 */
export const INDICATOR_HUES = [
  '#929bf5',
  '#a09b95',
  '#ef852e',
  '#53cae1',
  '#d58be6',
  '#add658',
  '#ddb049',
  '#f79497',
] as const
