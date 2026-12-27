// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
export type * from './types'
export { DEFAULT_WATCHLIST_ID } from './types'
export type { PersistenceAdapter } from './adapter'
export {
  LocalPersistenceAdapter,
  storageKey as persistenceStorageKey,
} from './local-adapter'
export { RemotePersistenceAdapter } from './remote-adapter'
