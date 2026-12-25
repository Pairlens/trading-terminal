// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

/** Chain plus address: one coin, whichever list it is in. */
export const coinKey = (token: LaunchpadToken): string =>
  `${token.chain}:${token.address}`
