// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a drawing holds next to something: whoever it names, with their bars. */
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import type { AskInstrument } from './ask'

/** An instrument the report names, with a chart of its own here. */
export type Around = {
  instrument: AskInstrument
  symbol: string
  candles: Array<CopilotCandle>
  side?: 'own' | 'payer' | 'supplier'
  /** It is here because a block named it, not because it was asked about. */
  named?: boolean
  /** How the block wrote it, where that is not its symbol. */
  written?: string
}

/** Whether that is what a block means: BTC, BTC-USDT or okx:BTC-USDT. */
export function goesBy(
  { symbol, instrument, written }: Omit<Around, 'candles'>,
  meant: string,
): boolean {
  const { market, id } = instrument.ref
  const wanted = meant.trim().toUpperCase()
  return [symbol, id, `${market}:${id}`, written].some(
    (name) => name?.toUpperCase() === wanted,
  )
}
