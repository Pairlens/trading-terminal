// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The steps, played on a drawn phone: a finger lands on the button of the
 * current step, the next thing opens, and at the end our icon drops onto the
 * Home Screen.
 *
 * It is a drawing and not a screen recording on purpose. Apple moves these
 * buttons around, and a drawing says where to press without promising that
 * everything around it looks the same.
 *
 * All layers are always there and `data-on` says which are up, so each one
 * leaves the way it came. See `install.css`.
 */
import {
  Copy,
  Download,
  Ellipsis,
  EllipsisVertical,
  Menu,
  RotateCw,
  Share,
  SquarePlus,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { InstallWay } from './install-way'
import type { Scene } from './install-steps'
import './install.css'

export const APP_ICON = '/logo192.png'

/** Our own icon the way a phone shows it. */
export function AppIcon({ className }: { className?: string }) {
  return (
    <img
      alt=""
      className={cn('block shrink-0 rounded-[23%]', className)}
      draggable={false}
      height={192}
      src={APP_ICON}
      width={192}
    />
  )
}

type Bar = {
  at: 'top' | 'bottom'
  /** Which side of the address the button is on, or in a row under it. */
  key: 'left' | 'right' | 'inside' | 'below'
  icon: LucideIcon
}

const BARS: Record<InstallWay, Bar> = {
  'safari-menu': { at: 'bottom', key: 'left', icon: Menu },
  'safari-dots': { at: 'bottom', key: 'right', icon: Ellipsis },
  'safari-share': { at: 'bottom', key: 'below', icon: Share },
  'ios-share': { at: 'top', key: 'inside', icon: Share },
  'ios-menu': { at: 'bottom', key: 'right', icon: Ellipsis },
  'android-menu': { at: 'top', key: 'right', icon: EllipsisVertical },
  'android-prompt': { at: 'top', key: 'right', icon: EllipsisVertical },
  'in-app': { at: 'top', key: 'right', icon: Ellipsis },
}

export function InstallFilm({
  way,
  scene,
  playing,
}: {
  way: InstallWay
  scene: Scene
  /** Off: the finger is already down, and nothing moves. */
  playing: boolean
}) {
  const { t } = useTranslation()
  const bar = BARS[way]
  const android = way.startsWith('android')
  const on = (which: Scene) => (scene === which ? '' : undefined)

  return (
    <div
      aria-hidden
      className="install-phone"
      data-playing={playing || undefined}
      data-scene={scene}
    >
      <PageBehind barAt={bar.at} />
      <BrowserBar bar={bar} on={scene === 'page'} />

      <div
        className="install-menu"
        data-at={bar.at}
        data-on={on('menu')}
        data-side={bar.key === 'left' ? 'left' : 'right'}
      >
        {/* Where Share is in Apple's menu: third on iOS 27, first on 26. */}
        {way === 'safari-dots' ? null : <Blank wide />}
        {way === 'safari-dots' ? null : <Blank />}
        <Target on={scene === 'menu'} row>
          {android ? (
            <Download className="size-[17px]" />
          ) : (
            <Share className="size-[17px]" />
          )}
          <span className="min-w-0 flex-1 leading-[1.15]">
            {t(
              android
                ? 'mobile.install.buttons.installAndShortcut'
                : 'mobile.install.buttons.share',
            )}
          </span>
        </Target>
        <Blank wide />
        {way === 'safari-dots' ? <Blank /> : null}
      </div>

      <div className="install-sheet" data-on={on('share')}>
        <div className="flex items-center gap-2.5 px-1">
          <AppIcon className="size-9" />
          <div className="grid gap-1.5">
            <b className="text-[13px] leading-none">Pairlens</b>
            <i className="install-bar w-24" />
          </div>
        </div>
        {way === 'safari-menu' ? (
          <div className="mt-4 grid grid-cols-4 gap-1">
            <Round />
            <Target
              label={t('mobile.install.buttons.addToHome')}
              on={scene === 'share'}
            >
              <SquarePlus className="size-5" />
            </Target>
            <Round />
            <Round />
          </div>
        ) : (
          <div className="mt-3.5 overflow-hidden rounded-2xl bg-paper p-1">
            <Blank wide />
            <Blank />
            <Target on={scene === 'share'} row>
              <span className="min-w-0 flex-1 leading-[1.15]">
                {t('mobile.install.buttons.addToHome')}
              </span>
              <SquarePlus className="size-[17px]" />
            </Target>
            <Blank wide />
          </div>
        )}
      </div>

      <div className="install-sheet install-sheet-tall" data-on={on('add')}>
        <div className="flex items-center justify-between">
          <span className="flex size-8 items-center justify-center rounded-full bg-paper">
            <X className="size-4" />
          </span>
          <Target on={scene === 'add'} pill>
            {t('mobile.install.buttons.add')}
          </Target>
        </div>
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-paper p-2.5">
          <AppIcon className="size-11" />
          <div className="grid gap-1.5">
            <b className="text-sm leading-none">Pairlens</b>
            <i className="install-bar w-28" />
          </div>
        </div>
        {way === 'safari-menu' || way === 'safari-dots' ? (
          <div className="mt-2 flex min-h-11 items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-1.5 text-[12.5px] leading-[1.15] font-medium">
            {t('mobile.install.buttons.openAsApp')}
            <span className="flex h-[22px] w-[38px] shrink-0 justify-end rounded-full bg-ink p-[3px]">
              <i className="size-4 rounded-full bg-cream" />
            </span>
          </div>
        ) : null}
      </div>

      <div className="install-ask" data-on={on('ask')}>
        <div className="flex items-center gap-2.5">
          <AppIcon className="size-11" />
          <div className="grid gap-1.5">
            <b className="text-sm leading-none">Pairlens</b>
            <i className="install-bar w-24" />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <Target on={scene === 'ask'} pill>
            {t('mobile.install.buttons.install')}
          </Target>
        </div>
      </div>

      <div className="install-home" data-on={on('home')}>
        <div className="grid grid-cols-4 gap-x-4 gap-y-5">
          {Array.from({ length: 8 }, (_, i) =>
            i === 5 ? (
              <span className="relative block" key={i}>
                <i className="install-hole" />
                <span className="install-landing">
                  <AppIcon className="w-full" />
                </span>
                <b className="install-name">Pairlens</b>
              </span>
            ) : (
              <i className="install-app" key={i} />
            ),
          )}
        </div>
        <div className="install-dock">
          {[0, 1, 2, 3].map((i) => (
            <i className="install-app" key={i} />
          ))}
        </div>
      </div>
    </div>
  )
}

/** The button of this step, and the finger that presses it. */
function Target({
  on,
  row,
  pill,
  label,
  children,
}: {
  on: boolean
  row?: boolean
  pill?: boolean
  /** Under a round button. */
  label?: string
  children: ReactNode
}) {
  return (
    <span className="relative block">
      <span
        className="install-target"
        data-on={on || undefined}
        data-shape={row ? 'row' : pill ? 'pill' : 'round'}
      >
        {children}
      </span>
      {on ? <i className="install-finger" /> : null}
      {label ? <b className="install-label">{label}</b> : null}
    </span>
  )
}

function Blank({ wide }: { wide?: boolean }) {
  return (
    <span className="flex h-[34px] items-center px-3">
      <i className={cn('install-bar', wide ? 'w-24' : 'w-16')} />
    </span>
  )
}

function Round() {
  return (
    <span className="grid justify-items-center gap-2">
      <i className="block size-12 rounded-full bg-paper" />
      <i className="install-bar w-8" />
    </span>
  )
}

/** The terminal, as little of it as it takes to recognize. */
function PageBehind({ barAt }: { barAt: 'top' | 'bottom' }) {
  return (
    <div className={cn('install-page', barAt === 'top' && 'pt-[72px]')}>
      <i className="block h-7 w-36 rounded-lg bg-cream" />
      <i className="mt-2 block h-2.5 w-20 rounded-full bg-cream-muted" />
      <svg className="mt-3 block w-full" viewBox="0 0 250 120">
        {CANDLES.map(([top, height], i) => (
          <g
            className={i % 3 === 1 ? 'fill-cream-muted' : 'fill-field-gold'}
            key={i}
          >
            <rect height={height} rx={3} width={11} x={i * 18.4} y={top} />
            <rect
              height={height + 22}
              rx={1}
              width={2}
              x={i * 18.4 + 4.5}
              y={top - 11}
            />
          </g>
        ))}
      </svg>
    </div>
  )
}

const CANDLES = [
  [74, 26],
  [80, 20],
  [62, 32],
  [56, 18],
  [60, 26],
  [70, 18],
  [50, 34],
  [44, 18],
  [48, 24],
  [30, 38],
  [34, 18],
  [22, 26],
  [26, 18],
  [12, 28],
] as const

function BrowserBar({ bar, on }: { bar: Bar; on: boolean }) {
  const Icon = bar.icon
  const key = (
    <Target on={on}>
      <Icon className="size-[18px]" />
    </Target>
  )
  const address = (
    <span className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
      <i className="install-bar w-24" />
    </span>
  )
  return (
    <div className="install-browser" data-at={bar.at} data-key={bar.key}>
      <div className="flex h-11 items-center gap-1 rounded-full bg-cream px-1">
        {bar.key === 'left' ? key : null}
        {address}
        {bar.key === 'left' ? (
          <span className="flex size-9 items-center justify-center text-cream-muted">
            <Copy className="size-4" />
          </span>
        ) : null}
        {bar.key === 'below' ? (
          <span className="flex size-9 items-center justify-center text-cream-muted">
            <RotateCw className="size-4" />
          </span>
        ) : null}
        {bar.key === 'inside' || bar.key === 'right' ? key : null}
      </div>
      {bar.key === 'below' ? (
        <div className="mt-1.5 flex h-11 items-center justify-between rounded-full bg-cream px-4">
          <i className="install-bar w-4" />
          <i className="install-bar w-4" />
          {key}
          <i className="install-bar w-4" />
          <i className="install-bar w-4" />
        </div>
      ) : null}
    </div>
  )
}
