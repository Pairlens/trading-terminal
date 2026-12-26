// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A bot's money. It counts in the quote of its pair, so a dollar coin reads as
 * dollars and everything else carries its own name: "+$152", "+€40.10",
 * "-0.0021 BTC".
 */
const SIGNS: Record<string, string> = {
  USD: '$',
  USDT: '$',
  USDC: '$',
  FDUSD: '$',
  TUSD: '$',
  DAI: '$',
  USDE: '$',
  PYUSD: '$',
  EUR: '€',
  EURC: '€',
  EURT: '€',
  GBP: '£',
  JPY: '¥',
  KRW: '₩',
}

/** The quote of a pair key, or '' for a key that has none. */
export function quoteOf(pair: string): string {
  return pair.split('-').at(1) ?? ''
}

export function quoteMoney(
  value: number,
  quote: string,
  options: { signed?: boolean; whole?: boolean } = {},
): string {
  if (!Number.isFinite(value)) return '--'
  const size = Math.abs(value)
  const sign = value < 0 ? '-' : options.signed && value > 0 ? '+' : ''
  const mark = SIGNS[quote.toUpperCase()] as string | undefined
  // Cents, unless the whole amount is smaller than a few of them.
  const digits = mark && (size === 0 || size >= 0.1)
  const text = size.toLocaleString(
    undefined,
    digits
      ? options.whole && size >= 10
        ? { maximumFractionDigits: 0 }
        : { minimumFractionDigits: 2, maximumFractionDigits: 2 }
      : { maximumSignificantDigits: 4 },
  )
  return mark ? `${sign}${mark}${text}` : `${sign}${text} ${quote}`.trimEnd()
}

/** A stretch of time in its biggest sensible unit: "3 days", "5 hours". */
export function spanText(ms: number, locale: string): string {
  const hours = ms / 3_600_000
  const [value, unit] =
    hours < 1
      ? [ms / 60_000, 'minute']
      : hours < 48
        ? [hours, 'hour']
        : hours < 24 * 90
          ? [hours / 24, 'day']
          : hours < 24 * 730
            ? [hours / (24 * 30.4), 'month']
            : [hours / (24 * 365), 'year']
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'long',
    maximumFractionDigits: 0,
  }).format(Math.floor(value + 0.05))
}
