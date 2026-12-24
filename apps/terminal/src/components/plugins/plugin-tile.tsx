// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Check, KeyRound, Loader2 } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { PluginMark } from './plugin-mark'
import { pluginLine, pluginShortName } from './plugin-names'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import type { ReactNode } from 'react'
import { missingConfigHint } from '@/lib/plugins/config-requirements'

/** How long a release counts as news. */
const NEWS_MS = 30 * 24 * 60 * 60 * 1000

function newsOf(entry: RegistryPluginEntry): 'new' | 'updated' | null {
  if (!entry.updatedAt) return null
  const age = Date.now() - new Date(entry.updatedAt).getTime()
  if (Number.isNaN(age) || age > NEWS_MS) return null
  return (entry.versions?.length ?? 0) > 1 ? 'updated' : 'new'
}

/** The grid every shelf of tiles sits in. */
export const TILE_WIDTH = 270
export const TILE_GAP = 10
export const TILE_GRID =
  'grid grid-cols-[repeat(auto-fill,minmax(min(270px,100%),1fr))] gap-2.5'

/** The surface of a tile, for the pages that put something else in it. */
export const TILE =
  'relative grid min-h-[76px] grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-[13px] rounded-board bg-card p-3.5'

/**
 * One plugin on a shelf: its logo, its name, what it gives you, and whether it
 * is already here. The whole tile opens its page; the button installs it.
 */
export function PluginTile({
  entry,
  installed,
  active,
  busy,
  onInstall,
}: {
  entry: RegistryPluginEntry
  installed: boolean
  active: boolean
  busy: boolean
  onInstall: (entry: RegistryPluginEntry) => void
}) {
  const { t } = useTranslation()
  const { manifest } = entry
  const name = pluginShortName(manifest)
  const news = newsOf(entry)
  const missing = installed && !active ? missingConfigHint(manifest) : null

  let state: ReactNode
  if (busy) {
    state = (
      <Loader2
        className="size-[18px] animate-spin text-muted-foreground"
        aria-label={t('pluginStore.installing')}
      />
    )
  } else if (!installed) {
    state = (
      <button
        type="button"
        onClick={() => onInstall(entry)}
        className="relative z-1 inline-flex h-[34px] cursor-pointer items-center rounded-chip bg-primary px-[13px] text-sm font-semibold text-primary-foreground transition-transform outline-hidden active:translate-y-px focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      >
        {t('pluginStore.install')}
      </button>
    )
  } else if (active) {
    state = (
      <Check
        role="img"
        aria-label={t('pluginStore.installedLabel')}
        className="size-[18px] text-muted-foreground"
        strokeWidth={2.25}
      />
    )
  } else if (missing) {
    state = (
      <span className="inline-flex text-muted-foreground" title={missing}>
        <KeyRound role="img" aria-label={missing} className="size-[17px]" />
      </span>
    )
  } else {
    state = (
      <span className="text-[13px] font-medium text-muted-foreground">
        {t('pluginStore.off')}
      </span>
    )
  }

  return (
    <article
      className={cn(
        TILE,
        'transition-transform duration-200 hover:-translate-y-[3px] motion-reduce:transition-none has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring',
      )}
    >
      <PluginMark
        id={manifest.id}
        icon={manifest.icon}
        themeColors={manifest.theme?.previewColors}
        size={44}
      />
      <span className="min-w-0">
        <b className="flex items-baseline gap-2 font-display text-[17px] leading-[1.1] font-semibold tracking-[-0.03em]">
          <Link
            to="/plugins"
            search={(prev) => ({ ...prev, manage: manifest.id })}
            className="truncate outline-hidden after:absolute after:inset-0"
          >
            {name}
          </Link>
          {news ? (
            <span className="shrink-0 font-sans text-xs font-medium tracking-normal text-muted-foreground">
              {t(
                news === 'new'
                  ? 'pluginStore.newBadge'
                  : 'pluginStore.updatedBadge',
              )}
            </span>
          ) : null}
        </b>
        <span className="mt-[3px] line-clamp-2 text-[13px] leading-tight text-muted-foreground">
          {pluginLine(manifest, t) || entry.tagline}
        </span>
      </span>
      {state}
    </article>
  )
}
