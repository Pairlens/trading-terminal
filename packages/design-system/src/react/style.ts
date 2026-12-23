// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { CSSProperties } from 'react'

import type { Hue } from '../classes.ts'

/** A style object that may carry custom properties. */
export function vars(
  values: Record<`--${string}`, string | number | undefined>,
): CSSProperties {
  return values
}

/** The colour behind a hue, for the places a class cannot reach. */
export function hueVar(name: Hue): string {
  return name.startsWith('asset-') ? `var(--${name})` : `var(--field-${name})`
}
