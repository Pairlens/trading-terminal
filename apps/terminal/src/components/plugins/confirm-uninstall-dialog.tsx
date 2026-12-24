// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The one uninstall confirmation, shared by the Plugin Store and the Installed
 * tab.
 *
 * It holds the manifest, not an id: the Store's product page can change under
 * an open dialog, and confirming has to remove the plugin the user was looking
 * at when they opened it.
 */

import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { AlertDialogAction } from '@pairlens/ui/components/ui/alert-dialog'

import { PluginQuestion, QUESTION_ACTION } from './plugin-question'
import type { PluginManifest } from '@pairlens/plugin-system'
import { pluginTitle } from '@/lib/plugin-text'

export type ConfirmUninstallDialogProps = {
  /** The plugin awaiting confirmation, captured when the dialog opened. */
  manifest: PluginManifest | null
  onOpenChange: (open: boolean) => void
  onConfirm: (manifest: PluginManifest) => void
}

export function ConfirmUninstallDialog({
  manifest,
  onOpenChange,
  onConfirm,
}: ConfirmUninstallDialogProps) {
  const { t } = useTranslation()
  // The window closes with the name it opened with still on it.
  const last = useRef(manifest)
  if (manifest) last.current = manifest
  const shown = manifest ?? last.current

  return (
    <PluginQuestion
      open={manifest !== null}
      onRefuse={() => onOpenChange(false)}
      face={
        shown
          ? {
              id: shown.id,
              icon: shown.icon,
              themeColors: shown.theme?.previewColors,
            }
          : undefined
      }
      title={t('pluginStore.uninstallPluginTitle', {
        name: shown ? pluginTitle(shown) : '',
      })}
      description={t('pluginStore.uninstallPluginDescription')}
      refuse={t('common.cancel')}
      action={
        <AlertDialogAction
          variant="solid"
          className={QUESTION_ACTION}
          onClick={() => {
            if (manifest) onConfirm(manifest)
          }}
        >
          {t('pluginStore.uninstall')}
        </AlertDialogAction>
      }
    />
  )
}
