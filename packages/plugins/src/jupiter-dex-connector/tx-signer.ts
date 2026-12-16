// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { base64ToBytes, bytesToBase64 } from '../lib/base64'
import type { VersionedTransaction } from '@solana/web3.js'

/**
 * Deserialize a base64-encoded Solana transaction (the shape every Jupiter
 * API returns), sign it with the wallet's base58 private key, and return
 * both the signed transaction and its base64 serialization.
 *
 * This is the single signing path for swaps (Swap API) and resting limit
 * orders (Trigger API) — and the unit the offline/testnet signing tests
 * verify cryptographically.
 *
 * web3.js 3 signs through WebCrypto Ed25519, so both the key import and the
 * signature are async. The base64 round trip deliberately avoids `Buffer`,
 * which does not exist in the browser or the desktop webview.
 */
export async function signBase64Transaction(
  base64Tx: string,
  privateKeyBase58: string,
): Promise<{ tx: VersionedTransaction; signedBase64: string }> {
  const { VersionedTransaction: VTx, Keypair } = await import('@solana/web3.js')
  const bs58 = await import('bs58')

  const tx = VTx.deserialize(base64ToBytes(base64Tx))
  const keypair = await Keypair.fromSecretKey(
    bs58.default.decode(privateKeyBase58),
  )
  await tx.sign([keypair])

  return {
    tx,
    signedBase64: bytesToBase64(tx.serialize()),
  }
}
