// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { getLedgerEntry } from './plugin-ledger'
import { withStoredSecrets } from './plugin-secrets'
import type { PluginConfigField, PluginManifest } from '@pairlens/plugin-system'
import i18n from '@/lib/i18n'
import { localizedText } from '@/lib/plugin-text'

/**
 * The config fields a settings form may show. A managed field is written by
 * the terminal itself (a sign-in), so a form that drew it would offer a
 * password box for something nobody can type.
 */
export function editableConfigFields(
  manifest: PluginManifest,
): Array<[string, PluginConfigField]> {
  return Object.entries(manifest.config).filter(([, field]) => !field.managed)
}

/**
 * Required config fields (declared in the manifest) that have no value on
 * this device: neither in the ledger nor, for a secret field, in the secret
 * store. A plugin with unmet required config cannot activate — e.g.
 * BYOK inference plugins without an API key — and the UI should say so
 * instead of showing a bare "disabled".
 */
export function missingRequiredConfig(manifest: PluginManifest): Array<{
  key: string
  label: string
  secret: boolean
}> {
  const config = withStoredSecrets(
    manifest.id,
    getLedgerEntry(manifest.id)?.config ?? {},
  )
  const missing: Array<{ key: string; label: string; secret: boolean }> = []
  for (const [key, field] of Object.entries(manifest.config)) {
    if (!field.required) continue
    const value = config[key]
    if (value === undefined || value === null || String(value).trim() === '') {
      missing.push({
        key,
        label: localizedText(field.label) ?? key,
        // A missing sign-in is setup to finish, not a key to paste.
        secret: field.type === 'secret' && !field.managed,
      })
    }
  }
  return missing
}

/** Short human hint for the missing config, e.g. "API key required". */
export function missingConfigHint(manifest: PluginManifest): string | null {
  const missing = missingRequiredConfig(manifest)
  if (missing.length === 0) return null
  return missing.some((m) => m.secret)
    ? i18n.t('pluginStore.apiKeyRequiredHint', {
        defaultValue: 'API key required',
      })
    : i18n.t('pluginStore.setupRequiredHint', {
        defaultValue: 'Setup required',
      })
}
