// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Takes keys and secrets out of a sentence before anybody reads it or writes it
 * down. An exchange can repeat the request in its answer. What has fewer than
 * eight letters stays, or a short passphrase would turn every sentence into
 * asterisks.
 */
export function redactSecrets(
  message: string,
  credentials: Record<string, string> | null | undefined,
): string {
  if (!credentials) return message
  let out = message
  for (const value of Object.values(credentials)) {
    if (typeof value === 'string' && value.length >= 8) {
      out = out.split(value).join('***')
    }
  }
  return out
}
