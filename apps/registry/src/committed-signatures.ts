// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Signatures for the official, locally served plugins, made once per change
 * by the "Sign official plugins" workflow and committed to
 * `apps/registry/signatures/official.json`.
 *
 * The registry used to sign official modules at startup, which meant the
 * official private key lived in the environment of a server that answers the
 * internet all day. Now the key is only loaded for the few seconds a signing
 * run takes, on GitHub's runners, and the registry serves what was committed.
 * It still verifies each signature against the pinned public key and the
 * bytes it is about to serve, so a stale or tampered file is never served as
 * valid: that entry falls back to whatever key the registry was given at
 * boot (a self-hosted key, or the committed dev key), and terminals refuse
 * anything their pinned keys do not verify.
 *
 * Shared by the registry and scripts/sign-official.ts. The script runs
 * without `bun install`, so every import here is a relative path to a file
 * with no dependencies of its own.
 */
import {
  sha256Hex,
  signPluginArtifact,
  verifyPluginSignature,
} from '../../../packages/shared/src/plugin-signing'
import { OFFICIAL_PUBLISHER_KEYS } from '../../../packages/shared/src/publisher-keys'
import type { PluginSigningInput } from '../../../packages/shared/src/plugin-signing'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'

export const OFFICIAL_SIGNATURES_PATH = new URL(
  '../signatures/official.json',
  import.meta.url,
).pathname

export type CommittedSignature = {
  version: string
  /** SHA-256 of the module the signature covers. Informational: the
   * signature itself binds the hashes. */
  moduleHash: string
  styleHash: string | null
  publisherKeyId: string
  signature: string
}

/** Keyed by plugin id. */
export type CommittedSignatures = Record<string, CommittedSignature>

function isCommittedSignature(value: unknown): value is CommittedSignature {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.version === 'string' &&
    typeof v.moduleHash === 'string' &&
    (v.styleHash === null || typeof v.styleHash === 'string') &&
    typeof v.publisherKeyId === 'string' &&
    typeof v.signature === 'string'
  )
}

/** A missing file is no signatures; a malformed one is too, with a warning. */
export async function readCommittedSignatures(
  path: string = OFFICIAL_SIGNATURES_PATH,
  warn: (line: string) => void = (line) => console.warn(line),
): Promise<CommittedSignatures> {
  const file = Bun.file(path)
  if (!(await file.exists())) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    warn(`[registry] ${path} is not valid JSON; ignoring it`)
    return {}
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    warn(`[registry] ${path} is not an object of signatures; ignoring it`)
    return {}
  }
  const out: CommittedSignatures = {}
  for (const [id, value] of Object.entries(parsed)) {
    if (isCommittedSignature(value)) out[id] = value
    else warn(`[registry] ignoring a malformed signature for '${id}'`)
  }
  return out
}

/** One file per entry, sorted, so a re-sign of unchanged bytes is no diff. */
export function serializeSignatures(signatures: CommittedSignatures): string {
  const sorted: CommittedSignatures = {}
  for (const id of Object.keys(signatures).sort()) sorted[id] = signatures[id]!
  return `${JSON.stringify(sorted, null, 2)}\n`
}

/**
 * True when the committed signature is for this version and verifies against
 * a trusted key over these exact bytes.
 */
export async function verifyCommittedSignature(
  signature: CommittedSignature,
  input: PluginSigningInput,
  trustedKeys: Readonly<Record<string, string>> = OFFICIAL_PUBLISHER_KEYS,
): Promise<boolean> {
  if (signature.version !== input.version) return false
  const publicKey = trustedKeys[signature.publisherKeyId]
  if (!publicKey) return false
  return verifyPluginSignature(input, signature.signature, publicKey)
}

/** The bytes of a `/static/...` artifact, or null for anything else. */
export async function readLocalArtifact(
  url: string | undefined,
): Promise<string | null> {
  if (!url || !url.startsWith('/static/')) return null
  try {
    const file = Bun.file(new URL(`..${url}`, import.meta.url).pathname)
    if (await file.exists()) return await file.text()
  } catch {
    // fall through
  }
  return null
}

export async function signingInputFor(
  entry: RegistryPluginEntry,
): Promise<PluginSigningInput | null> {
  const moduleText = await readLocalArtifact(entry.moduleUrl)
  if (moduleText === null) return null
  return {
    pluginId: entry.manifest.id,
    version: entry.manifest.version,
    moduleText,
    styleText: await readLocalArtifact(entry.styleUrl),
  }
}

/**
 * Signs every entry with the given key, and checks each signature against
 * the public key pinned for that key id before returning it, so a wrong
 * secret fails the run instead of committing signatures no terminal accepts.
 */
export async function signEntries(
  entries: ReadonlyArray<RegistryPluginEntry>,
  privateKeyB64: string,
  publisherKeyId: string,
  trustedKeys: Readonly<Record<string, string>> = OFFICIAL_PUBLISHER_KEYS,
): Promise<CommittedSignatures> {
  const publicKey = trustedKeys[publisherKeyId]
  if (!publicKey) {
    throw new Error(`'${publisherKeyId}' is not a pinned publisher key`)
  }
  const out: CommittedSignatures = {}
  for (const entry of entries) {
    const input = await signingInputFor(entry)
    if (!input) {
      throw new Error(
        `'${entry.manifest.id}' has no module on disk at ${entry.moduleUrl ?? '(no moduleUrl)'}`,
      )
    }
    const { signature } = await signPluginArtifact(
      input,
      privateKeyB64,
      publisherKeyId,
    )
    if (!(await verifyPluginSignature(input, signature, publicKey))) {
      throw new Error(
        `The signing key does not match the public key pinned as '${publisherKeyId}'`,
      )
    }
    out[input.pluginId] = {
      version: input.version,
      moduleHash: await sha256Hex(input.moduleText),
      styleHash: input.styleText ? await sha256Hex(input.styleText) : null,
      publisherKeyId,
      signature,
    }
  }
  return out
}
