// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/**
 * Base64 <-> bytes without `Buffer`.
 *
 * `Buffer` is a Node global. Bun has it, so code that leans on it passes
 * every test here and then throws `ReferenceError: Buffer is not defined`
 * in the browser and the desktop webview, where nothing polyfills it.
 * Solana transactions and account data cross this boundary on every swap,
 * bridge and LP read, so they go through these two functions instead.
 */

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** UTF-8 bytes of a string (PDA seeds are ASCII literals). */
export function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}
