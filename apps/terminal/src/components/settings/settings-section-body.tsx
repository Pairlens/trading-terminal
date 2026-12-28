// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One settings section's body, by id. The settings dialog and the phone's
 * settings screen both draw from here, so there is no second copy to drift on
 * the first section anyone adds. Profile is not here: the phone has a screen
 * of its own for it.
 */
import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SettingsTitle } from './settings-kit'
import { settingsSectionNameKey } from './settings-nav'
import type { SettingsNavId } from './settings-nav'
import { lazyChunk } from '@/lib/lazy-chunk'

// Every section is a chunk of its own, fetched when it is opened.
// `lazyChunk` rather than `React.lazy`: these chunks are fetched long after
// first paint, so a tab left open across a deploy asks for hashes the live
// build no longer has. See @/lib/lazy-chunk.
const LazyPluginsSection = lazyChunk(() =>
  import('./plugins-section').then((m) => ({ default: m.PluginsSection })),
)
const LazyAppearanceSection = lazyChunk(() =>
  import('./appearance-section').then((m) => ({
    default: m.AppearanceSection,
  })),
)
const LazyPerformanceSection = lazyChunk(() =>
  import('./performance-section').then((m) => ({
    default: m.PerformanceSection,
  })),
)
const LazyLanguageSection = lazyChunk(() =>
  import('./language-section').then((m) => ({ default: m.LanguageSection })),
)
const LazyRegionSection = lazyChunk(() =>
  import('./region-section').then((m) => ({ default: m.RegionSection })),
)
const LazyCurrencySection = lazyChunk(() =>
  import('./currency-section').then((m) => ({ default: m.CurrencySection })),
)
const LazyRiskSection = lazyChunk(() =>
  import('./risk-section').then((m) => ({ default: m.RiskSection })),
)
const LazyPrivacySection = lazyChunk(() =>
  import('./privacy-section').then((m) => ({ default: m.PrivacySection })),
)
const LazyIntelligenceSection = lazyChunk(() =>
  import('./billing-section').then((m) => ({ default: m.IntelligenceSection })),
)
const LazyAiSection = lazyChunk(() =>
  import('./ai-section').then((m) => ({ default: m.AiSection })),
)
const LazyKeyboardSection = lazyChunk(() =>
  import('./keyboard-section').then((m) => ({
    default: m.KeyboardSection,
  })),
)
const LazySecuritySection = lazyChunk(() =>
  import('./security-section').then((m) => ({
    default: m.SecuritySection,
  })),
)
const LazyNotificationsSection = lazyChunk(() =>
  import('./notifications-section').then((m) => ({
    default: m.NotificationsSection,
  })),
)
// Agents and Desktop only exist in the Tauri build.
const LazyAgentsSection = lazyChunk(() =>
  import('./agents-section').then((m) => ({ default: m.AgentsSection })),
)
const LazyDesktopSection = lazyChunk(() =>
  import('./desktop-section').then((m) => ({
    default: m.DesktopSection,
  })),
)
// Cloud sync only exists when an App Server is configured.
const LazyCloudSyncSection = lazyChunk(() =>
  import('./cloud-sync-section').then((m) => ({
    default: m.CloudSyncSection,
  })),
)

export function SettingsSectionFallback() {
  return (
    <div className="flex h-32 items-center justify-center">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

export function SettingsSectionBody({ section }: { section: SettingsNavId }) {
  const { t } = useTranslation()

  return (
    <React.Suspense fallback={<SettingsSectionFallback />}>
      {section === 'plugins' ? (
        <LazyPluginsSection />
      ) : section === 'appearance' ? (
        <LazyAppearanceSection />
      ) : section === 'performance' ? (
        <LazyPerformanceSection />
      ) : section === 'language' ? (
        <LazyLanguageSection />
      ) : section === 'region' ? (
        <LazyRegionSection />
      ) : section === 'currency' ? (
        <LazyCurrencySection />
      ) : section === 'risk' ? (
        <LazyRiskSection />
      ) : section === 'privacy' ? (
        <LazyPrivacySection />
      ) : section === 'security' ? (
        <LazySecuritySection />
      ) : section === 'keyboard' ? (
        <LazyKeyboardSection />
      ) : section === 'notifications' ? (
        <LazyNotificationsSection />
      ) : section === 'desktop' ? (
        <LazyDesktopSection />
      ) : section === 'cloud-sync' ? (
        <LazyCloudSyncSection />
      ) : section === 'billing' ? (
        <LazyIntelligenceSection />
      ) : section === 'ai' ? (
        <LazyAiSection />
      ) : section === 'agents' ? (
        <LazyAgentsSection />
      ) : (
        <SettingsTitle
          title={t(settingsSectionNameKey(section))}
          description={t('settings.comingSoon')}
        />
      )}
    </React.Suspense>
  )
}
