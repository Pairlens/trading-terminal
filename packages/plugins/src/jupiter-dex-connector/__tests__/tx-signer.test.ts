// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import {
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import { base64ToBytes, bytesToBase64 } from '../../lib/base64'
import { signBase64Transaction } from '../tx-signer'
import type { Blockhash } from '@solana/web3.js'

/** Any 32 bytes make a valid blockhash for signing; no network involved. */
function dummyKey(): PublicKey {
  return new PublicKey(crypto.getRandomValues(new Uint8Array(32)))
}

/**
 * Build an unsigned v0 transaction the way Jupiter's APIs return them
 * (base64-serialized, signature slots zeroed). The blockhash only needs to
 * be 32 bytes for signing — no network involved.
 */
function buildUnsignedBase64(payer: Keypair): string {
  const message = new TransactionMessage({
    payerKey: payer.publicKey,
    recentBlockhash: dummyKey().toBase58() as string as Blockhash,
    instructions: [
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: dummyKey(),
        lamports: 1_000n,
      }),
    ],
  }).compileToV0Message()
  return bytesToBase64(new VersionedTransaction(message).serialize())
}

describe('signBase64Transaction — cryptographic verification', () => {
  it('produces an ed25519 signature that verifies against the message', async () => {
    const payer = await Keypair.generate()
    const unsigned = buildUnsignedBase64(payer)

    const { tx } = await signBase64Transaction(
      unsigned,
      bs58.encode(payer.secretKey),
    )

    const signature = tx.signatures[0]
    expect(signature.some((b) => b !== 0)).toBe(true)
    expect(
      nacl.sign.detached.verify(
        tx.message.serialize(),
        signature,
        payer.publicKey.toBytes(),
      ),
    ).toBe(true)
  })

  it('round-trips through base64 with the signature intact', async () => {
    const payer = await Keypair.generate()
    const unsigned = buildUnsignedBase64(payer)

    const { tx, signedBase64 } = await signBase64Transaction(
      unsigned,
      bs58.encode(payer.secretKey),
    )

    const reparsed = VersionedTransaction.deserialize(
      base64ToBytes(signedBase64),
    )
    expect(reparsed.signatures[0]).toEqual(tx.signatures[0])
    expect(
      nacl.sign.detached.verify(
        reparsed.message.serialize(),
        reparsed.signatures[0],
        payer.publicKey.toBytes(),
      ),
    ).toBe(true)
  })

  it('a wrong key cannot produce a signature for the payer slot', async () => {
    const payer = await Keypair.generate()
    const intruder = await Keypair.generate()
    const unsigned = buildUnsignedBase64(payer)

    // Signing with a key that is not a required signer must throw
    await expect(
      signBase64Transaction(unsigned, bs58.encode(intruder.secretKey)),
    ).rejects.toThrow()
  })

  it('signs with no Buffer global, as in the browser and the desktop webview', async () => {
    const payer = await Keypair.generate()
    const unsigned = buildUnsignedBase64(payer)
    const saved = globalThis.Buffer
    // @ts-expect-error: removing the Node global on purpose
    delete globalThis.Buffer
    try {
      const { tx } = await signBase64Transaction(
        unsigned,
        bs58.encode(payer.secretKey),
      )
      expect(
        nacl.sign.detached.verify(
          tx.message.serialize(),
          tx.signatures[0],
          payer.publicKey.toBytes(),
        ),
      ).toBe(true)
    } finally {
      globalThis.Buffer = saved
    }
  })
})
