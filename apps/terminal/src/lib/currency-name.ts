// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** "Euro", in the language of the terminal. */
export function currencyName(
  code: string,
  fallback: string,
  locale: string,
): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'currency' }).of(code)
    if (!name || name === code) return fallback
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)
  } catch {
    return fallback
  }
}
