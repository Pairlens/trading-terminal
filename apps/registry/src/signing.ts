// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Registry-side artifact signatures.
 *
 * Every locally-served plugin module (and its optional stylesheet) needs the
 * detached Ed25519 signature + content hash the terminal requires before it
 * will install a registry plugin. Each one is checked against the ACTUAL
 * bytes served, so the catalog can't drift out of sync with what's on disk.
 *
 * Official entries are signed ahead of time: the "Sign official plugins"
 * workflow signs them when a change lands on main and commits the result to
 * `signatures/official.json` (see committed-signatures.ts). At startup the
 * registry verifies each committed signature against the pinned official key
 * and the bytes on disk and serves it, so the official private key never has
 * to be in this server's environment. An official entry with no valid
 * committed signature (a self-hosted registry, local dev, or the minute
 * between a merge and its signing commit) is signed at startup with the boot
 * key below, if there is one.
 *
 * Boot key sources (first found wins), one keypair per tier:
 *
 *   Official entries:
 *   1. REGISTRY_SIGNING_KEY            — base64 PKCS#8 Ed25519 private key
 *   2. REGISTRY_SIGNING_KEY_FILE       — path to a file containing the above
 *   3. apps/registry/keys/dev-publisher.key  — committed DEV key (dev only)
 *
 *   Community entries (tier: 'community') use a SEPARATE key so terminals can
 *   attach the sandbox-only restriction to the key that verified the bytes.
 *   They are built from source at startup, so they are still signed here:
 *   1. REGISTRY_COMMUNITY_SIGNING_KEY
 *   2. REGISTRY_COMMUNITY_SIGNING_KEY_FILE
 *   3. apps/registry/keys/dev-community.key  — committed DEV key (dev only)
 *
 * Key ids default to REGISTRY_SIGNING_KEY_ID / REGISTRY_COMMUNITY_SIGNING_KEY_ID
 * or the respective dev key id; the committed dev keys are always served
 * under their own dev ids. A missing key leaves that tier unsigned —
 * terminals refuse unsigned entries, so the failure mode is "no install".
 */
import { sha256Hex, signPluginArtifact } from '@pairlens/shared/plugin-signing'
import {
  DEV_COMMUNITY_PUBLISHER_KEY_ID,
  DEV_PUBLISHER_KEY_ID,
  OFFICIAL_PUBLISHER_KEYS,
} from '@pairlens/shared/publisher-keys'

import { fullCatalog } from './community'
import {
  readCommittedSignatures,
  signingInputFor,
  verifyCommittedSignature,
} from './committed-signatures'
import type { PluginSignature } from '@pairlens/shared/plugin-signing'

export type ArtifactSignature = PluginSignature & { moduleHash: string }

const signatureByPluginId = new Map<string, ArtifactSignature>()

type SigningKey = { keyB64: string; keyId: string }

async function resolveKey(env: {
  inlineVar: string
  fileVar: string
  idVar: string
  devKeyFile: string
  devKeyId: string
}): Promise<SigningKey | null> {
  const inline = process.env[env.inlineVar]
  if (inline) {
    return {
      keyB64: inline.trim(),
      keyId: process.env[env.idVar] ?? env.devKeyId,
    }
  }

  const configuredFile = process.env[env.fileVar]
  const filePath =
    configuredFile ??
    new URL(`../keys/${env.devKeyFile}`, import.meta.url).pathname
  try {
    const file = Bun.file(filePath)
    if (await file.exists()) {
      const keyB64 = (await file.text()).trim()
      if (keyB64) {
        // The committed dev key is always served under its own id: a key id
        // left in the environment after its key was removed must not label
        // dev signatures as something else.
        const keyId = configuredFile
          ? (process.env[env.idVar] ?? env.devKeyId)
          : env.devKeyId
        return { keyB64, keyId }
      }
    }
  } catch {
    // fall through
  }
  return null
}

function resolveOfficialKey(): Promise<SigningKey | null> {
  return resolveKey({
    inlineVar: 'REGISTRY_SIGNING_KEY',
    fileVar: 'REGISTRY_SIGNING_KEY_FILE',
    idVar: 'REGISTRY_SIGNING_KEY_ID',
    devKeyFile: 'dev-publisher.key',
    devKeyId: DEV_PUBLISHER_KEY_ID,
  })
}

function resolveCommunityKey(): Promise<SigningKey | null> {
  return resolveKey({
    inlineVar: 'REGISTRY_COMMUNITY_SIGNING_KEY',
    fileVar: 'REGISTRY_COMMUNITY_SIGNING_KEY_FILE',
    idVar: 'REGISTRY_COMMUNITY_SIGNING_KEY_ID',
    devKeyFile: 'dev-community.key',
    devKeyId: DEV_COMMUNITY_PUBLISHER_KEY_ID,
  })
}

export type InitSignaturesOptions = {
  /** Where the committed official signatures live (tests point elsewhere). */
  committedPath?: string
  /** Keys a committed signature may verify against. Default: the pinned
   * official keys, so a committed file can never vouch for anything else. */
  trustedOfficialKeys?: Readonly<Record<string, string>>
}

/**
 * Attach a signature to every catalog entry that has a locally-served module.
 * Call once at startup. Non-fatal: entries that can't be signed simply won't
 * carry a signature (and the terminal will refuse them, as intended).
 */
export async function initSignatures(
  options: InitSignaturesOptions = {},
): Promise<void> {
  const committed = await readCommittedSignatures(options.committedPath)
  const officialKey = await resolveOfficialKey()
  const communityKey = await resolveCommunityKey()
  signatureByPluginId.clear()
  let fromCommitted = 0

  for (const entry of fullCatalog()) {
    const input = await signingInputFor(entry)
    if (!input) continue
    const moduleHash = await sha256Hex(input.moduleText)
    const community = entry.tier === 'community'

    if (!community) {
      const sig = committed[entry.manifest.id]
      if (
        sig &&
        (await verifyCommittedSignature(
          sig,
          input,
          options.trustedOfficialKeys ?? OFFICIAL_PUBLISHER_KEYS,
        ))
      ) {
        signatureByPluginId.set(entry.manifest.id, {
          signature: sig.signature,
          publisherKeyId: sig.publisherKeyId,
          moduleHash,
        })
        fromCommitted++
        continue
      }
      if (sig) {
        console.warn(
          `[registry] The committed signature for '${entry.manifest.id}' does not match ${entry.manifest.version} on disk; it is re-signed when the change reaches main.`,
        )
      }
    }

    const key = community ? communityKey : officialKey
    if (!key) {
      console.warn(
        `[registry] No ${entry.tier ?? 'official'} signing key — '${entry.manifest.id}' will be unsigned and rejected by the terminal.`,
      )
      continue
    }
    try {
      const sig = await signPluginArtifact(input, key.keyB64, key.keyId)
      signatureByPluginId.set(entry.manifest.id, { ...sig, moduleHash })
    } catch (err) {
      console.warn(
        `[registry] Failed to sign '${entry.manifest.id}':`,
        err instanceof Error ? err.message : err,
      )
    }
  }
  console.info(
    `[registry] ${signatureByPluginId.size} local plugin module(s) signed: ${fromCommitted} from committed signatures, ${
      signatureByPluginId.size - fromCommitted
    } at boot (official key '${officialKey?.keyId ?? 'none'}', community key '${
      communityKey?.keyId ?? 'none'
    }').`,
  )
}

/** Merge the computed signature fields into an entry before it is served. */
export function withSignature<
  T extends { manifest: { id: string }; moduleUrl?: string },
>(entry: T): T {
  const sig = signatureByPluginId.get(entry.manifest.id)
  if (!sig) return entry
  return {
    ...entry,
    signature: sig.signature,
    publisherKeyId: sig.publisherKeyId,
    moduleHash: sig.moduleHash,
  }
}
