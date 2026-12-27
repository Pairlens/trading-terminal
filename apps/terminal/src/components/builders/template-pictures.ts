// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Which drawing goes with which ready-made script, by template id. */
import type { ScriptPictureKind } from './script-picture'

export const SCRIPT_PICTURES: Record<string, ScriptPictureKind> = {
  sma: 'sma',
  rsi: 'rsi',
  macd: 'macd',
  bollinger: 'bollinger',
  supertrend: 'supertrend',
  htf: 'htf',
  'ema-cross': 'ema-cross',
  'rsi-reversion': 'rsi-reversion',
  breakout: 'breakout',
}
