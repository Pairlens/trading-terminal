// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Signs the official plugins the registry serves from its own disk and writes
 * `apps/registry/signatures/official.json`.
 *
 * The "Sign official plugins" workflow runs it on every merge to main that
 * touches one of them, then commits the file. Nobody runs it by hand in the
 * normal course of things. It runs WITHOUT `bun install`: everything it
 * imports is a relative path to one of this repo's dependency-free files, so
 * no third-party package shares a process with the key.
 *
 *   OFFICIAL_SIGNING_KEY=<base64 PKCS#8> bun apps/registry/scripts/sign-official.ts
 *   bun apps/registry/scripts/sign-official.ts --check
 *
 * `OFFICIAL_SIGNING_KEY_ID` picks the pinned key id when more than one
 * official key is pinned (during a rotation). `--check` needs no key: it says
 * which committed signatures still match the bytes, and exits 1 if any does
 * not.
 */
import {
  OFFICIAL_SIGNATURES_PATH,
  readCommittedSignatures,
  serializeSignatures,
  signEntries,
  signingInputFor,
  verifyCommittedSignature,
} from '../src/committed-signatures'
import { OFFICIAL_LOCAL_ENTRIES } from '../src/official-modules'
import { OFFICIAL_PUBLISHER_KEYS } from '../../../packages/shared/src/publisher-keys'

async function check(): Promise<number> {
  const committed = await readCommittedSignatures()
  let stale = 0
  for (const entry of OFFICIAL_LOCAL_ENTRIES) {
    const id = entry.manifest.id
    const input = await signingInputFor(entry)
    const sig = committed[id]
    const ok =
      input !== null &&
      sig !== undefined &&
      (await verifyCommittedSignature(sig, input))
    if (!ok) stale++
    console.info(
      `${ok ? 'ok   ' : 'stale'} ${id}@${entry.manifest.version}${
        sig ? '' : ' (no signature)'
      }`,
    )
  }
  return stale === 0 ? 0 : 1
}

async function sign(): Promise<number> {
  const keyB64 = process.env.OFFICIAL_SIGNING_KEY?.trim()
  if (!keyB64) {
    console.error('OFFICIAL_SIGNING_KEY is not set')
    return 1
  }
  const pinned = Object.keys(OFFICIAL_PUBLISHER_KEYS)
  const keyId =
    process.env.OFFICIAL_SIGNING_KEY_ID?.trim() ||
    (pinned.length === 1 ? pinned[0] : undefined)
  if (!keyId) {
    console.error(
      `Several official keys are pinned (${pinned.join(', ')}); set OFFICIAL_SIGNING_KEY_ID`,
    )
    return 1
  }

  const before = await Bun.file(OFFICIAL_SIGNATURES_PATH)
    .text()
    .catch(() => '')
  const signatures = await signEntries(OFFICIAL_LOCAL_ENTRIES, keyB64, keyId)
  const after = serializeSignatures(signatures)
  if (after === before) {
    console.info(
      `Signatures already current for ${Object.keys(signatures).length} plugin(s)`,
    )
    return 0
  }
  await Bun.write(OFFICIAL_SIGNATURES_PATH, after)
  for (const [id, sig] of Object.entries(signatures)) {
    console.info(`signed ${id}@${sig.version} with '${sig.publisherKeyId}'`)
  }
  return 0
}

const mode = process.argv.includes('--check') ? check : sign
try {
  process.exit(await mode())
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
