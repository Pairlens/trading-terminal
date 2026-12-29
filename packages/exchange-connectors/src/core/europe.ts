// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * The European Economic Area. Since its rules for crypto (MiCA) several
 * exchanges are a company of their own there, with other markets and accounts.
 */

const COUNTRIES = new Set(
  (
    'EEA AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO ' +
    'SK SI ES SE IS LI NO'
  ).split(' '),
)

export const isEuropean = (region: string | null): boolean =>
  COUNTRIES.has((region ?? '').toUpperCase())
