// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The code of the plugins on this device, in IndexedDB.
 *
 * A plugin's module, its stylesheet and what is known about both are written in
 * one transaction, because the signature covers all of them: half of one
 * version beside half of another is a plugin that is thrown out at the next
 * start.
 *
 * A downloaded update has not run here yet, so the version it replaces stays
 * beside it until it has. Finding an earlier version is therefore how a start
 * knows that the newest one is on trial (see `first-starts.ts`).
 */
import type { PluginInstallSource } from '@pairlens/shared/registry-types'
import type { PluginSignature } from '@pairlens/shared/plugin-signing'

const DB_NAME = 'pairlens-plugin-cache'
const DB_VERSION = 2
const MODULES = 'modules'
const META = 'meta'
const STYLES = 'styles'
const STORES = [MODULES, META, STYLES]

export type CachedModuleMeta = {
  pluginId: string
  version: string
  source: PluginInstallSource
  cachedAt: number
  /**
   * Signature + content hash captured at first (verified) install. Re-checked
   * on every cached load so a tampered IndexedDB entry fails closed.
   */
  signature?: PluginSignature
  moduleHash?: string
}

export type CachedCode = {
  moduleText: string
  styleText: string | null
  /** Missing only for entries of very old builds. */
  meta: CachedModuleMeta | null
}

/** Which of the two copies: the newest, or the one that ran before it. */
export type Copy = 'newest' | 'earlier'

const keyOf = (pluginId: string, copy: Copy): string =>
  copy === 'newest' ? pluginId : `earlier:${pluginId}`

function answerOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export class ModuleCache {
  private opening: Promise<IDBDatabase> | null = null

  /** What is stored, or null. Throws when the storage itself cannot be read. */
  async read(
    pluginId: string,
    copy: Copy = 'newest',
  ): Promise<CachedCode | null> {
    const tx = await this.start('readonly')
    return readFrom(tx, keyOf(pluginId, copy))
  }

  /**
   * Store the newest version. `keepEarlier` when it has not run yet: the
   * version that is there moves aside instead of being written over. One that
   * is aside already stays, because then the newest has not run either.
   */
  async write(
    pluginId: string,
    code: CachedCode,
    { keepEarlier = false } = {},
  ): Promise<void> {
    const tx = await this.start('readwrite')
    const newest = keyOf(pluginId, 'newest')
    const earlier = keyOf(pluginId, 'earlier')
    if (keepEarlier) {
      const aside = await readFrom(tx, earlier)
      const current = aside ? null : await readFrom(tx, newest)
      if (current) writeTo(tx, earlier, current)
    } else {
      deleteFrom(tx, earlier)
    }
    writeTo(tx, newest, code)
    await finished(tx)
  }

  /**
   * The newest did not start: the earlier version takes its place again. Null
   * when there is none, which is also what a second window finds.
   */
  async putEarlierBack(pluginId: string): Promise<CachedCode | null> {
    const tx = await this.start('readwrite')
    const earlier = await readFrom(tx, keyOf(pluginId, 'earlier'))
    if (earlier) {
      writeTo(tx, keyOf(pluginId, 'newest'), earlier)
      deleteFrom(tx, keyOf(pluginId, 'earlier'))
    }
    await finished(tx)
    return earlier
  }

  /** The newest runs: the earlier version has done its duty. */
  async dropEarlier(pluginId: string): Promise<void> {
    const tx = await this.start('readwrite')
    deleteFrom(tx, keyOf(pluginId, 'earlier'))
    await finished(tx)
  }

  /**
   * The newest version when it has not run on this device yet, or null. Its
   * number is null when its code was thrown out and only the earlier is left.
   */
  async onTrial(pluginId: string): Promise<{ version: string | null } | null> {
    const tx = await this.start('readonly')
    const [earlier, newest] = await Promise.all([
      readFrom(tx, keyOf(pluginId, 'earlier')),
      readFrom(tx, keyOf(pluginId, 'newest')),
    ])
    return earlier ? { version: newest?.meta?.version ?? null } : null
  }

  async remove(pluginId: string, copies: ReadonlyArray<Copy>): Promise<void> {
    const tx = await this.start('readwrite')
    for (const copy of copies) deleteFrom(tx, keyOf(pluginId, copy))
    await finished(tx)
  }

  private async start(mode: IDBTransactionMode): Promise<IDBTransaction> {
    return (await this.open()).transaction(STORES, mode)
  }

  private open(): Promise<IDBDatabase> {
    this.opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        for (const store of STORES) {
          if (!request.result.objectStoreNames.contains(store)) {
            request.result.createObjectStore(store)
          }
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => {
        this.opening = null // the next call tries again
        reject(request.error)
      }
    })
    return this.opening
  }
}

async function readFrom(
  tx: IDBTransaction,
  key: string,
): Promise<CachedCode | null> {
  // Asked for together: a transaction closes itself once nothing is pending.
  const [moduleText, styleText, meta] = await Promise.all([
    answerOf<string | undefined>(tx.objectStore(MODULES).get(key)),
    answerOf<string | undefined>(tx.objectStore(STYLES).get(key)),
    answerOf<CachedModuleMeta | undefined>(tx.objectStore(META).get(key)),
  ])
  if (!moduleText) return null
  return { moduleText, styleText: styleText ?? null, meta: meta ?? null }
}

function writeTo(tx: IDBTransaction, key: string, code: CachedCode): void {
  tx.objectStore(MODULES).put(code.moduleText, key)
  if (code.styleText) tx.objectStore(STYLES).put(code.styleText, key)
  else tx.objectStore(STYLES).delete(key)
  if (code.meta) tx.objectStore(META).put(code.meta, key)
  else tx.objectStore(META).delete(key)
}

function deleteFrom(tx: IDBTransaction, key: string): void {
  for (const store of STORES) tx.objectStore(store).delete(key)
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    // Out of room aborts the transaction without an error of a request.
    tx.onabort = () => reject(tx.error)
  })
}
