// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Which registry plugins come from: ours, or an address of the user's own. */
import { STORAGE_PREFIX } from '@/lib/storage-prefix'

export const DEFAULT_REGISTRY_URL = 'https://registry.pairlens.finance'

/** The key that `useRegistrySettings` keeps, before the prefix. */
export const REGISTRY_SETTINGS_KEY = 'plugin-registry-settings'

export type RegistryMode = 'official' | 'custom'

export type RegistrySettings = {
  mode: RegistryMode
  customUrl: string
  customAcknowledged: boolean
}

export const DEFAULT_REGISTRY_SETTINGS: RegistrySettings = {
  mode: 'official',
  customUrl: '',
  customAcknowledged: false,
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** The address these settings mean: ours, until another is agreed to. */
export function registryUrlOf(settings: RegistrySettings): string {
  const customUrl = settings.customUrl.trim()
  return settings.mode === 'custom' &&
    settings.customAcknowledged &&
    isValidUrl(customUrl)
    ? customUrl
    : DEFAULT_REGISTRY_URL
}

/** The same outside React. */
export function getRegistryUrl(): string {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + REGISTRY_SETTINGS_KEY)
    if (raw) return registryUrlOf(JSON.parse(raw) as RegistrySettings)
  } catch {
    // Unreadable: ours.
  }
  return DEFAULT_REGISTRY_URL
}
