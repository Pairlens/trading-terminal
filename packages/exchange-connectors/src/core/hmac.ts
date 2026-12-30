// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Signing with a secret both sides know, as most exchanges want it. */

import { hmac } from '@noble/hashes/hmac.js'
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js'

export const bytesOf = (text: string): Uint8Array =>
  new TextEncoder().encode(text)

export const hmacSha256 = (
  secret: string | Uint8Array,
  text: string,
): Uint8Array =>
  hmac(
    sha256,
    typeof secret === 'string' ? bytesOf(secret) : secret,
    bytesOf(text),
  )

export const hmacSha384 = (secret: string, text: string): Uint8Array =>
  hmac(sha384, bytesOf(secret), bytesOf(text))

/** For a secret that is more than text, and signs more than text. */
export const hmacSha512 = (secret: Uint8Array, said: Uint8Array): Uint8Array =>
  hmac(sha512, secret, said)

export const digest = (text: string): Uint8Array => sha256(bytesOf(text))

export const digest512 = (text: string): Uint8Array => sha512(bytesOf(text))

export const base64 = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))

/** Throws when it is none. */
export const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))

export const hex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
