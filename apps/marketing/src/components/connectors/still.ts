// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The first moment of the recording, for the page before any script has run.
import type { Level } from '@pairlens/fast-exchange-connectors'

export const STILL: { bids: Array<Level>; asks: Array<Level> } = {
  bids: [
    [48639.5, 0.11947],
    [48638.8, 0.0001],
    [48638.1, 0.0001],
    [48637.4, 0.0001],
    [48636.8, 0.00206],
    [48636.7, 0.0001],
    [48636.6, 0.00002],
    [48636.5, 0.05],
    [48636.4, 0.05201],
    [48636.3, 0.05],
  ],
  asks: [
    [48639.6, 0.25601],
    [48640.3, 0.00412],
    [48640.4, 0.35414],
    [48640.5, 0.00001],
    [48640.9, 0.0001],
    [48641.4, 0.12021],
    [48641.5, 0.3016],
    [48641.9, 0.00021],
    [48642, 0.00001],
    [48642.3, 0.00031],
  ],
}
