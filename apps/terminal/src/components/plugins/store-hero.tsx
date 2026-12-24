// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The featured plugins, side by side: one open, the others a spine you can
 * read. Pressing a spine opens it and folds the one that was. Nothing moves on
 * its own, so whatever somebody is reading stays where it is.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Skeleton } from '@pairlens/ui/components/ui/skeleton'

import { PluginMark } from './plugin-mark'
import { pluginShortName } from './plugin-names'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import { pluginDescription, pluginTitle } from '@/lib/plugin-text'

const FIELDS = [
  'bg-field-iris',
  'bg-field-cyan',
  'bg-field-orange',
  'bg-field-green',
]

const BUTTON =
  'inline-flex h-11 cursor-pointer items-center rounded-xl px-[18px] text-[15px] font-semibold transition-transform outline-hidden active:translate-y-px focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-transparent disabled:pointer-events-none disabled:opacity-60'

export function StoreHero({
  entries,
  categoryLabel,
  isInstalled,
  busyId,
  onManage,
  onInstall,
  onDetails,
}: {
  entries: Array<RegistryPluginEntry>
  categoryLabel: (entry: RegistryPluginEntry) => string
  isInstalled: (pluginId: string) => boolean
  busyId: string | null
  onManage: (entry: RegistryPluginEntry) => void
  onInstall: (entry: RegistryPluginEntry) => void
  onDetails: (entry: RegistryPluginEntry) => void
}) {
  const { t } = useTranslation()
  const [openId, setOpenId] = useState<string | null>(null)
  const open = entries.some((e) => e.manifest.id === openId)
    ? openId
    : entries[0]?.manifest.id

  return (
    <div className="@container flex h-[372px] gap-2.5" data-tip="plugin-hero">
      {entries.map((entry, i) => {
        const { manifest } = entry
        const on = manifest.id === open
        const title = pluginTitle(manifest)
        const mark = (size: number) => (
          <PluginMark
            id={manifest.id}
            icon={manifest.icon}
            size={size}
            // The cloud's own tile is this same cyan.
            className={
              manifest.id === 'pairlens-intelligence'
                ? 'bg-ink text-field-cyan'
                : undefined
            }
          />
        )
        return (
          <section
            key={manifest.id}
            aria-label={title}
            className={cn(
              'relative min-w-0 overflow-hidden rounded-board text-ink transition-[flex-grow,flex-basis] duration-500 ease-settle motion-reduce:transition-none',
              FIELDS[i % FIELDS.length],
              on ? 'flex-[1_1_600px]' : 'flex-[0_1_128px]',
            )}
          >
            <button
              type="button"
              onClick={() => setOpenId(manifest.id)}
              aria-expanded={on}
              aria-label={title}
              tabIndex={on ? -1 : 0}
              className={cn(
                'absolute inset-0 flex cursor-pointer flex-col items-start justify-between p-5 outline-hidden transition-opacity duration-200 focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-inset',
                on && 'pointer-events-none opacity-0',
              )}
            >
              {mark(52)}
              <b
                lang="en"
                className="rotate-180 font-display text-[34px] leading-none font-bold tracking-[-0.045em] whitespace-nowrap [text-orientation:sideways] [writing-mode:vertical-rl]"
              >
                {pluginShortName(manifest).replace(/^Pairlens /, '')}
              </b>
            </button>
            <div
              inert={!on}
              className={cn(
                'absolute inset-y-0 left-0 flex w-[min(940px,calc(100cqw-414px))] min-w-[440px] flex-col px-[34px] pt-8 pb-[30px]',
                on
                  ? 'opacity-100 transition-opacity delay-150 duration-300'
                  : 'pointer-events-none opacity-0 transition-opacity duration-100',
              )}
            >
              <span className="flex items-center gap-2.5 text-[15px] font-semibold">
                {mark(36)}
                {title}
                <span className="font-medium">{categoryLabel(entry)}</span>
              </span>
              <h2
                lang="en"
                className="mt-3 max-w-[700px] font-display text-[clamp(40px,4.9cqw,66px)] leading-[0.92] font-bold tracking-[-0.06em] text-balance"
              >
                {entry.featuredTitle ?? title}
              </h2>
              <p
                lang="en"
                className="mt-4 max-w-[560px] text-base leading-[1.4] font-medium"
              >
                {entry.featuredText ?? pluginDescription(manifest)}
              </p>
              <div className="mt-auto flex gap-2">
                <button
                  type="button"
                  disabled={busyId === manifest.id}
                  onClick={() =>
                    isInstalled(manifest.id)
                      ? onManage(entry)
                      : onInstall(entry)
                  }
                  className={cn(BUTTON, 'bg-ink text-cream')}
                >
                  {busyId === manifest.id
                    ? t('pluginStore.installing')
                    : isInstalled(manifest.id)
                      ? t('pluginStore.managePlugin')
                      : t('pluginStore.install')}
                </button>
                <button
                  type="button"
                  onClick={() => onDetails(entry)}
                  className={cn(BUTTON, 'bg-field-well')}
                >
                  {t('pluginStore.details')}
                </button>
              </div>
            </div>
          </section>
        )
      })}
    </div>
  )
}

export function StoreHeroSkeleton() {
  return (
    <div className="flex h-[372px] gap-2.5" aria-hidden>
      <Skeleton className="flex-[1_1_600px] rounded-board" />
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="flex-[0_1_128px] rounded-board" />
      ))}
    </div>
  )
}
