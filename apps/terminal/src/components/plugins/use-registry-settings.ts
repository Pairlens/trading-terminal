// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { usePersistedState } from '@/hooks/use-persisted-state'
import {
  DEFAULT_REGISTRY_SETTINGS,
  DEFAULT_REGISTRY_URL,
  REGISTRY_SETTINGS_KEY,
  registryUrlOf,
} from '@/lib/plugins/registry-settings'

export function useRegistrySettings() {
  const [settings, setSettings] = usePersistedState(
    REGISTRY_SETTINGS_KEY,
    DEFAULT_REGISTRY_SETTINGS,
  )

  return {
    settings,
    setSettings,
    effectiveUrl: registryUrlOf(settings),
    defaultUrl: DEFAULT_REGISTRY_URL,
  }
}
