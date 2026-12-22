// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { verifyPluginSignature } from '@pairlens/shared/plugin-signing'
import {
  DEV_PUBLISHER_KEY_ID,
  DEV_PUBLISHER_PUBLIC_KEY,
} from '@pairlens/shared/publisher-keys'

import { CATALOG } from '../catalog'
import {
  readCommittedSignatures,
  serializeSignatures,
  signEntries,
  signingInputFor,
  verifyCommittedSignature,
} from '../committed-signatures'
import { OFFICIAL_LOCAL_ENTRIES } from '../official-modules'
import { initSignatures, withSignature } from '../signing'
import type { CommittedSignatures } from '../committed-signatures'

const DEV_PRIVATE_KEY = (
  await Bun.file(
    new URL('../../keys/dev-publisher.key', import.meta.url).pathname,
  ).text()
).trim()
const DEV_TRUST = { [DEV_PUBLISHER_KEY_ID]: DEV_PUBLISHER_PUBLIC_KEY }
const devStarter = OFFICIAL_LOCAL_ENTRIES.find(
  (e) => e.manifest.id === 'dev-starter',
)!

const dirs: Array<string> = []
async function tempFile(contents: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'registry-signatures-'))
  dirs.push(dir)
  const path = join(dir, 'official.json')
  await writeFile(path, contents)
  return path
}

const savedEnv = { ...process.env }
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true })
  for (const name of ['REGISTRY_SIGNING_KEY', 'REGISTRY_SIGNING_KEY_ID']) {
    if (savedEnv[name] === undefined) delete process.env[name]
    else process.env[name] = savedEnv[name]
  }
})

function devSigned(): Promise<CommittedSignatures> {
  return signEntries(
    OFFICIAL_LOCAL_ENTRIES,
    DEV_PRIVATE_KEY,
    DEV_PUBLISHER_KEY_ID,
    DEV_TRUST,
  )
}

describe('the official list', () => {
  test('covers every official module served from disk', () => {
    const local = CATALOG.filter(
      (e) => e.tier !== 'community' && e.moduleUrl?.startsWith('/static/'),
    ).map((e) => e.manifest.id)
    expect(local.sort()).toEqual(
      OFFICIAL_LOCAL_ENTRIES.map((e) => e.manifest.id).sort(),
    )
  })
})

describe('committed signatures', () => {
  test('sign, then verify against these bytes and this version only', async () => {
    const signatures = await devSigned()
    expect(Object.keys(signatures).sort()).toEqual(['dev-starter', 'dev-sync'])
    const input = (await signingInputFor(devStarter))!
    const sig = signatures['dev-starter']

    expect(await verifyCommittedSignature(sig, input, DEV_TRUST)).toBe(true)
    expect(
      await verifyCommittedSignature(
        sig,
        { ...input, moduleText: `${input.moduleText};` },
        DEV_TRUST,
      ),
    ).toBe(false)
    expect(
      await verifyCommittedSignature(
        { ...sig, version: '9.9.9' },
        { ...input, version: '9.9.9' },
        DEV_TRUST,
      ),
    ).toBe(false)
    // The default trust is the pinned official keys, never the dev key.
    expect(await verifyCommittedSignature(sig, input)).toBe(false)
  })

  test('a key that is not the pinned one fails the run', async () => {
    await expect(
      signEntries(
        OFFICIAL_LOCAL_ENTRIES,
        DEV_PRIVATE_KEY,
        DEV_PUBLISHER_KEY_ID,
      ),
    ).rejects.toThrow('not a pinned publisher key')
    await expect(
      signEntries(
        OFFICIAL_LOCAL_ENTRIES,
        DEV_PRIVATE_KEY,
        'pairlens-official-2026',
      ),
    ).rejects.toThrow('does not match the public key pinned')
  })

  test('the file is sorted and stable, and a bad one is ignored', async () => {
    const signatures = await devSigned()
    const text = serializeSignatures(signatures)
    expect(text.endsWith('}\n')).toBe(true)
    expect(serializeSignatures(await devSigned())).toBe(text)
    expect(await readCommittedSignatures(await tempFile(text))).toEqual(
      signatures,
    )

    const warnings: Array<string> = []
    const warn = (line: string) => warnings.push(line)
    expect(await readCommittedSignatures('/no/such/file.json', warn)).toEqual(
      {},
    )
    expect(
      await readCommittedSignatures(await tempFile('{nope'), warn),
    ).toEqual({})
    const partial = await readCommittedSignatures(
      await tempFile(JSON.stringify({ ...signatures, broken: { version: 1 } })),
      warn,
    )
    expect(Object.keys(partial).sort()).toEqual(['dev-starter', 'dev-sync'])
    expect(warnings).toHaveLength(2)
  })
})

describe('initSignatures', () => {
  test('serves a committed signature that verifies, without a boot key', async () => {
    const signatures = await devSigned()
    // Any boot signature would carry this marker id instead.
    process.env.REGISTRY_SIGNING_KEY = DEV_PRIVATE_KEY
    process.env.REGISTRY_SIGNING_KEY_ID = 'boot-key'
    await initSignatures({
      committedPath: await tempFile(serializeSignatures(signatures)),
      trustedOfficialKeys: DEV_TRUST,
    })
    const served = withSignature(devStarter)
    expect(served.signature).toBe(signatures['dev-starter'].signature)
    expect(served.publisherKeyId).toBe(DEV_PUBLISHER_KEY_ID)
  })

  test('a stale committed signature falls back to the boot key', async () => {
    const signatures = await devSigned()
    const stale = {
      ...signatures,
      'dev-starter': { ...signatures['dev-starter'], version: '0.0.1' },
    }
    process.env.REGISTRY_SIGNING_KEY = DEV_PRIVATE_KEY
    process.env.REGISTRY_SIGNING_KEY_ID = 'boot-key'
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    await initSignatures({
      committedPath: await tempFile(serializeSignatures(stale)),
      trustedOfficialKeys: DEV_TRUST,
    })
    expect(
      warn.mock.calls.some((c) => String(c[0]).includes("'dev-starter'")),
    ).toBe(true)
    warn.mockRestore()
    expect(withSignature(devStarter).publisherKeyId).toBe('boot-key')
    // dev-sync's committed signature was still good.
    const devSync = OFFICIAL_LOCAL_ENTRIES.find(
      (e) => e.manifest.id === 'dev-sync',
    )!
    expect(withSignature(devSync).publisherKeyId).toBe(DEV_PUBLISHER_KEY_ID)
  })

  test('the committed dev key never borrows a leftover key id', async () => {
    delete process.env.REGISTRY_SIGNING_KEY
    process.env.REGISTRY_SIGNING_KEY_ID = 'pairlens-official-2026'
    await initSignatures({ committedPath: '/no/such/file.json' })
    const served = withSignature(devStarter)
    expect(served.publisherKeyId).toBe(DEV_PUBLISHER_KEY_ID)
    const input = (await signingInputFor(devStarter))!
    expect(
      await verifyPluginSignature(
        input,
        served.signature!,
        DEV_PUBLISHER_PUBLIC_KEY,
      ),
    ).toBe(true)
  })
})
