// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type {
  IndicatorInstanceInput,
  IndicatorParams,
  IndicatorType,
} from '@pairlens/fast-financial-charts/types'
import { INDICATOR_CATALOG } from '@/lib/indicators/indicator-catalog'
import {
  customIndicatorRegistry,
  isCustomIndicatorType,
} from '@/lib/indicators/custom-indicator-registry'
import { defaultParamsFromInputs } from '@/lib/indicators/custom-indicator-definitions'

// ---------------------------------------------------------------------------
// Name → indicator instance, for callers that only have a name.
//
// The picker builds an instance from a catalog entry, so it always carries a
// `pane` and the entry's default params. The assistant had neither: it sent
// `{ type }` and let the engine fill the gaps, and the engine's fallback pane
// is `overlay` for everything except RSI, MACD, ATR and Volume. That put every
// other oscillator — Stochastic, ADX, and every Python indicator declaring
// `pane='sub'` — on the price axis, where a 0..100 line sits so far off a
// PEPE-USDT scale that the chart reads as "the indicator did not render".
//
// So both doors go through the same table now. A custom indicator can also be
// named by its title or its script id: the assistant creates a script and then
// wants it on the chart, and `custom:user-indicators:<scriptId>` is a machine
// string nothing hands it.
// ---------------------------------------------------------------------------

export type IndicatorRequestOverrides = {
  /** Shorthand the assistant's add_indicator still speaks. */
  period?: number
  params?: Record<string, unknown>
  color?: string
}

/** Fold a loose params record onto the resolved defaults. */
function mergeParams(
  defaults: IndicatorParams | null,
  overrides: IndicatorRequestOverrides | undefined,
): IndicatorParams {
  const merged: IndicatorParams = { ...(defaults ?? {}) }
  for (const [key, value] of Object.entries(overrides?.params ?? {})) {
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      merged[key] = value
    }
  }
  // `period` is the legacy single-knob shorthand. Against a known indicator
  // it only means anything when that input exists, so a Python script with a
  // `length` input never gains a stray `period` key it would ignore. Against
  // a type we have no table for, it is passed through as given.
  if (overrides?.period != null && (defaults === null || 'period' in merged)) {
    merged.period = overrides.period
  }
  return merged
}

const squash = (value: string): string =>
  value.toLowerCase().replace(/[\s_-]/g, '')

const findBuiltIn = (requested: string) => {
  const wanted = squash(requested)
  return (
    INDICATOR_CATALOG.find((entry) => entry.type === requested) ??
    INDICATOR_CATALOG.find((entry) => squash(entry.type) === wanted)
  )
}

const findCustom = (requested: string) => {
  const wanted = squash(requested)
  const entries = customIndicatorRegistry.getAll()
  return (
    entries.find((entry) => entry.type === requested) ??
    entries.find((entry) => squash(entry.type) === wanted) ??
    entries.find((entry) => squash(entry.descriptor.meta.title) === wanted) ??
    // `custom:<provider>:<metaId>` — the meta id is the script id, which is
    // what list_scripts and create_script hand back.
    entries.find((entry) => squash(entry.descriptor.meta.id) === wanted)
  )
}

/**
 * Why a name cannot be drawn, with the closest names that can, or null when it
 * can. The engine draws nothing for a type it does not know and says nothing
 * about it, so without this the assistant reported "Added bollinger" over a
 * chart that had not changed. The catalog is the engine's whole list (a test
 * holds the two together), so a name in neither table really is unknown. A
 * `custom:` type is left alone: its definition may still be on its way.
 */
export function unknownIndicator(requested: string): string | null {
  if (
    findBuiltIn(requested) ||
    findCustom(requested) ||
    isCustomIndicatorType(requested)
  )
    return null
  const wanted = squash(requested)
  const names = [
    ...INDICATOR_CATALOG.map((entry) => entry.type as string),
    ...customIndicatorRegistry
      .getAll()
      .map((entry) => entry.descriptor.meta.title),
  ]
  const close = names.filter((name) => {
    const known = squash(name)
    const initials = squash(name.replace(/[^A-Z]/g, ''))
    return (
      known.includes(wanted) ||
      wanted.includes(known) ||
      (wanted.length > 1 && initials === wanted)
    )
  })
  return (
    `There is no indicator called "${requested}", so nothing was added.` +
    (close.length > 0 ? ` Close: ${close.slice(0, 5).join(', ')}.` : '')
  )
}

/**
 * Resolve a requested indicator name to a full instance: the real type
 * string, its default params (with any overrides folded in) and the pane it
 * belongs in. A name nobody knows passes through untouched; a caller that
 * must not fail in silence asks `unknownIndicator` first.
 */
export function resolveIndicatorRequest(
  requested: string,
  overrides?: IndicatorRequestOverrides,
): Omit<IndicatorInstanceInput, 'seriesId'> {
  const builtIn = findBuiltIn(requested)
  if (builtIn) {
    return {
      type: builtIn.type,
      params: mergeParams(builtIn.defaultParams, overrides),
      pane: builtIn.pane,
      ...(overrides?.color ? { color: overrides.color } : {}),
    }
  }

  const custom = findCustom(requested)
  if (custom) {
    return {
      type: custom.type,
      params: mergeParams(
        defaultParamsFromInputs(custom.descriptor.meta.inputs),
        overrides,
      ),
      pane: custom.descriptor.meta.pane === 'overlay' ? 'overlay' : 'separate',
      ...(overrides?.color ? { color: overrides.color } : {}),
    }
  }

  // Unregistered custom type: keep the type (a definition may still arrive —
  // the engine recomputes on register) but do NOT let it default to overlay,
  // which is the wrong pane for most scripts and cannot be corrected later.
  const params = mergeParams(null, overrides)
  return {
    type: requested as IndicatorType,
    ...(Object.keys(params).length > 0 ? { params } : {}),
    ...(isCustomIndicatorType(requested) ? { pane: 'separate' as const } : {}),
    ...(overrides?.color ? { color: overrides.color } : {}),
  }
}
