// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two screens the phone can open on, before there is any code to draw
 * them: Discover, and the chart of an address.
 *
 * It is rendered once, at the end of a build, into the page itself
 * (`scripts/fix-spa-shell.ts`), and never in the browser. So there are no
 * hooks here and no data: `lib/boot-screen.ts` puts the words in, and the
 * places come from the classes the real screens use. When one of those moves,
 * this moves with it; when their markup changes, `phone-start.smoke.ts` says
 * so.
 */
import { Search } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { TABS } from '../lib/tabs'
import { TILE_ORDER } from '../lib/tile-order'
import { BLOCK_TITLE } from '../primitives/phone-kit'
import { GhostPlot } from '../stage/ghost-plot'
import { BOOT_WORD_KEYS } from './boot-word-keys'
import type { ReactNode } from 'react'
import type { MobileTab } from '../mobile-focus-context'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import { assetClassIcon } from '@/lib/asset-class/icons'
import { assetClassVisual } from '@/lib/asset-class/visuals'

/** English, from the catalog: what the build puts in before anybody is known. */
export type Translate = (key: string) => string

export function BootOutlines({ t }: { t: Translate }) {
  return (
    <>
      <Screen lit="discover" t={t}>
        <section className="pl-layer" data-layer="discover">
          <div className="pl-layer-body">
            <DiscoverOutline t={t} />
          </div>
        </section>
      </Screen>
      <Screen lit="chart" t={t}>
        <ChartOutline t={t} />
      </Screen>
    </>
  )
}

function Word({
  name,
  t,
  className,
}: {
  name: keyof typeof BOOT_WORD_KEYS
  t: Translate
  className?: string
}) {
  return (
    <span className={className} data-boot-word={name}>
      {t(BOOT_WORD_KEYS[name])}
    </span>
  )
}

function Screen({
  lit,
  t,
  children,
}: {
  lit: 'discover' | 'chart'
  t: Translate
  children: ReactNode
}) {
  return (
    <div
      className="pl-mobile-root relative h-svh w-full overflow-hidden bg-background"
      data-boot-screen={lit}
    >
      <div className="install-banner pl-boot-banner">
        <div className="install-banner-open">
          {/* Lazy, so that a computer that never shows it never fetches it. */}
          <img
            alt=""
            className="block size-7 shrink-0 rounded-[23%]"
            loading="lazy"
            src="/logo192.png"
          />
          <Word className="min-w-0 truncate" name="install" t={t} />
        </div>
      </div>
      {/* Before the screen: a phone paints what it has read so far, and in the
          simulator the bar came a moment after everything else. */}
      <div className="pl-tabs">
        {TABS.map((tab) => (
          <Tab icon={tab.icon} id={tab.id} key={tab.id} on={tab.id === lit}>
            {tab.id === lit ? (
              <Word className="pl-tab-name" name={lit} t={t} />
            ) : null}
          </Tab>
        ))}
      </div>
      {children}
    </div>
  )
}

function Tab({
  id,
  icon: Icon,
  on,
  children,
}: {
  id: MobileTab
  icon: (typeof TABS)[number]['icon']
  on: boolean
  children: ReactNode
}) {
  return (
    <div className="pl-tab" data-on={on ? '' : undefined} data-tab={id}>
      <span className="pl-tab-icon">
        {Icon ? (
          <Icon className="size-[22px]" strokeWidth={1.8} />
        ) : (
          <AssistantMark size={22} />
        )}
      </span>
      {children}
    </div>
  )
}

function DiscoverOutline({ t }: { t: Translate }) {
  return (
    <div className="px-4 pt-5 pb-5">
      <div className="mb-4 flex items-center gap-3">
        <div className="pl-boot-title -ml-[3px] min-w-0 flex-1 font-display leading-none font-bold tracking-[-0.055em]">
          <Word name="title" t={t} />
        </div>
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-card">
          <Search className="size-5" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {TILE_ORDER.map((cls) => (
          <Tile cls={cls} key={cls} t={t} />
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div className="h-[132px] rounded-2xl bg-card" />
        <div className="h-[132px] rounded-2xl bg-card" />
      </div>
      <div className={cn(BLOCK_TITLE, 'pt-6')}>
        <Word name="featured" t={t} />
      </div>
    </div>
  )
}

function Tile({ cls, t }: { cls: InstrumentClass; t: Translate }) {
  const Icon = assetClassIcon(cls)
  const { fill, nameKey } = assetClassVisual(cls)
  return (
    <div
      className={cn(
        'relative flex h-[86px] items-end rounded-2xl px-[15px] pb-[15px]',
        fill,
      )}
      data-boot-tile={cls}
    >
      <span
        className="pl-boot-tile min-w-0 truncate py-0.5 font-display leading-none font-bold tracking-[-0.05em]"
        data-boot-word={cls}
      >
        {t(nameKey)}
      </span>
      <Icon className="absolute top-[13px] right-[13px] size-6" />
    </div>
  )
}

function ChartOutline({ t }: { t: Translate }) {
  return (
    <>
      <div className="pl-top">
        {TILE_ORDER.map((cls) => {
          const Icon = assetClassIcon(cls)
          const { fill, nameKey } = assetClassVisual(cls)
          return (
            <div
              className={cn('pl-top-chip max-w-[46%] min-w-0 shrink-0', fill)}
              data-boot-class={cls}
              hidden
              key={cls}
            >
              <Icon className="size-[22px] shrink-0" />
              <span className="min-w-0 truncate pr-1" data-boot-word={cls}>
                {t(nameKey)}
              </span>
            </div>
          )
        })}
        <div className="pl-top-chip min-w-0 flex-1 font-normal text-muted-foreground">
          <Word name="connecting" t={t} />
        </div>
        <div className="pl-top-chip w-[46px] shrink-0" />
      </div>
      <div className="pl-ghost">
        <div className="pl-ghost-price" />
        <div className="pl-ghost-line" />
        <GhostPlot />
      </div>
    </>
  )
}
