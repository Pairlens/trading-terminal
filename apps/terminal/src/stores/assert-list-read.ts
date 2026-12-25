// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import i18n from '@/lib/i18n'
import { VaultSealedError } from '@/lib/security/vault/vault-errors'

type StoredList = {
  status: 'idle' | 'loading' | 'ready' | 'sealed' | 'error'
  load: () => Promise<void>
}

/**
 * Throws unless the stored list is in memory.
 *
 * Adding an account or a wallet writes the index again from the list in
 * memory. After a read that failed (someone pressed Deny on a macOS keychain
 * prompt, or the Secret Service is down) that list is empty, and an index
 * written from it drops every account already stored: the keys stay in the
 * keychain with nothing left that knows about them.
 */
export async function assertListRead(get: () => StoredList): Promise<void> {
  await get().load()
  const { status } = get()
  if (status === 'ready') return
  if (status === 'sealed') throw new VaultSealedError()
  throw new Error(i18n.t('security.lock.keychainUnavailable'))
}
