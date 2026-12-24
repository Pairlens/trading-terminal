// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'

export type PreviewParams = Record<string, number | boolean | string>

/** Default value for every declared input. */
export function defaultPreviewParams(meta: CustomIndicatorMeta): PreviewParams {
  const params: PreviewParams = {}
  for (const input of meta.inputs) params[input.key] = input.default
  return params
}
