// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Signing with a secret both sides know, as most exchanges want it. */

import { hmac } from '@noble/hashes/hmac.js'
import { sha256 } from '@noble/hashes/sha2.js'

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

export const hmacSha256 = (secret: string, text: string): Uint8Array =>
  hmac(sha256, bytesOf(secret), bytesOf(text))

export const digest = (text: string): Uint8Array => sha256(bytesOf(text))

export const base64 = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))

export const hex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
