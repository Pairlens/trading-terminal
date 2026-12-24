// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'
import type { ClassValue } from 'clsx'

// The frame's own corners (see --radius-chip in styles.css). Named here so
// `rounded-chip` replaces a primitive's `rounded-lg` instead of losing to it.
const twMerge = extendTailwindMerge({
  extend: { theme: { radius: ['pick', 'chip', 'board'] } },
})

export function cn(...inputs: Array<ClassValue>) {
  return twMerge(clsx(inputs))
}
