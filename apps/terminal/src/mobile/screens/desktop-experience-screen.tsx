// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "What the phone does not have", as an invitation rather than an apology.
 *
 * Two groups, because the honest answer has two halves: a wider window (any
 * browser past 768px, a tablet included) opens the surfaces with many panels,
 * and the desktop APP adds what a browser cannot do at all.
 *
 * Every line can be checked against this repo:
 *   - workspaces and their store, bots, indicators, workflows and plugins are
 *     all in `DESKTOP_ONLY_PREFIXES` (use-mobile-route-sync.ts)
 *   - eight connectors declare `requiresDesktop` in packages/plugins/src
 *   - the `keychain_*` Tauri commands hold the desktop's credentials
 *   - closing the window hides it, so bots go on; more windows are Tauri-only
 */
import { memo, useRef } from 'react'
import {
  AppWindow,
  Bot,
  ChartLine,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Moon,
  Puzzle,
  Share,
  Workflow,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { useOverlayMotion } from '../primitives/full-screen-overlay'
import { BLOCK_TITLE, BigButton, IconButton } from '../primitives/phone-kit'
import type { LucideIcon } from 'lucide-react'
import { sectionFill } from '@/components/chrome/rail-chrome'
import { Bust } from '@/components/entry/bust'
import { toast } from '@/lib/messages'
import { useAffiliate } from '@/hooks/use-affiliate'
import { track } from '@/lib/analytics-events'
import { fitTitle } from '@/lib/fit-title'
import { terminalLink } from '@/lib/referral'

type Entry = {
  id: string
  icon: LucideIcon
  /** The colour the thing has on the desktop's rail, where it has one. */
  fill: string
  title: string
  body: string
}

/** Whole keys: the check of the texts cannot follow a template. */
const WIDER_WINDOW: Array<Entry> = [
  {
    id: 'workspaces',
    icon: LayoutDashboard,
    fill: sectionFill('workspaces'),
    title: 'mobile.desktopInvite.workspaces.title',
    body: 'mobile.desktopInvite.workspaces.body',
  },
  {
    id: 'bots',
    icon: Bot,
    fill: sectionFill('bots'),
    title: 'mobile.desktopInvite.bots.title',
    body: 'mobile.desktopInvite.bots.body',
  },
  {
    id: 'indicators',
    icon: ChartLine,
    fill: sectionFill('indicators'),
    title: 'mobile.desktopInvite.indicators.title',
    body: 'mobile.desktopInvite.indicators.body',
  },
  {
    id: 'workflows',
    icon: Workflow,
    fill: sectionFill('workflows'),
    title: 'mobile.desktopInvite.workflows.title',
    body: 'mobile.desktopInvite.workflows.body',
  },
  {
    id: 'plugins',
    icon: Puzzle,
    fill: sectionFill('plugins'),
    title: 'mobile.desktopInvite.plugins.title',
    body: 'mobile.desktopInvite.plugins.body',
  },
]

const DESKTOP_APP: Array<Entry> = [
  {
    id: 'venues',
    icon: Landmark,
    fill: 'bg-field-gold text-ink',
    title: 'mobile.desktopInvite.venues.title',
    body: 'mobile.desktopInvite.venues.body',
  },
  {
    id: 'keychain',
    icon: KeyRound,
    fill: 'bg-field-green text-ink',
    title: 'mobile.desktopInvite.keychain.title',
    body: 'mobile.desktopInvite.keychain.body',
  },
  {
    id: 'background',
    icon: Moon,
    fill: 'bg-field-iris text-ink',
    title: 'mobile.desktopInvite.background.title',
    body: 'mobile.desktopInvite.background.body',
  },
  {
    id: 'windows',
    icon: AppWindow,
    fill: 'bg-field-magenta text-ink',
    title: 'mobile.desktopInvite.windows.title',
    body: 'mobile.desktopInvite.windows.body',
  },
]

const TITLE = { size: 72, width: 320, height: 132, leading: 0.86 }

export default memo(function DesktopExperienceScreen({
  onClose,
}: {
  onClose: () => void
}) {
  const { t } = useTranslation()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const leave = useOverlayMotion(rootRef, onClose)
  const title = t('mobile.desktopInvite.screenTitle')

  return (
    <div
      aria-label={title}
      className="pl-overlay fixed inset-x-0 top-0 z-[60] bg-background"
      ref={rootRef}
      role="dialog"
      style={{ bottom: 'var(--pl-tabbar-total)' }}
    >
      <div className="h-full overflow-y-auto overscroll-contain">
        {/* Everything in it is a part of its height, so a short phone gets
            the same picture, smaller. */}
        <header className="@container-size relative h-[min(520px,66svh)] overflow-hidden bg-field-gold text-ink">
          <h2
            className="relative z-1 max-w-[66cqh] pt-[calc(var(--pl-safe-top)+12cqh)] pl-4 font-display leading-[0.86] font-bold tracking-[-0.075em] text-balance"
            style={{
              fontSize: `${(fitTitle(title, TITLE) / 5.2).toFixed(2)}cqh`,
            }}
          >
            {title}
          </h2>
          <Bust className="-bottom-[24.6cqh] left-[max(46px,calc(100cqw-68cqh))] w-[92.3cqh] transition-[translate] duration-700 ease-arrive motion-reduce:transition-none starting:translate-y-24" />
        </header>
        <div className="px-4 pt-[22px] pb-7">
          <p className="text-lg leading-[1.38] font-medium text-pretty">
            {t('mobile.desktopInvite.lead')}
          </p>
          <Things
            entries={WIDER_WINDOW}
            title={t('mobile.desktopInvite.widerWindow')}
          />
          <Things
            entries={DESKTOP_APP}
            title={t('mobile.desktopInvite.desktopApp')}
          />
          <p className="mt-5 text-[15px] leading-[1.45] text-pretty text-quiet">
            {t('mobile.desktopInvite.where')}
          </p>
          <ContinueOnComputer />
        </div>
      </div>
      <IconButton
        className="absolute top-[calc(var(--pl-safe-top)+10px)] right-3 bg-ink text-cream"
        icon={X}
        label={t('common.close')}
        onClick={leave}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0"
        data-overlay-wash
      />
    </div>
  )
})

function Things({ title, entries }: { title: string; entries: Array<Entry> }) {
  const { t } = useTranslation()
  return (
    <section className="mt-7">
      <h3 className={BLOCK_TITLE}>{title}</h3>
      <ul className="mt-1">
        {entries.map(({ id, icon: Icon, fill, ...entry }) => (
          <li className="flex gap-3.5 py-[13px]" key={id}>
            <span
              className={cn(
                'flex size-[46px] shrink-0 items-center justify-center rounded-[15px]',
                fill,
              )}
            >
              <Icon aria-hidden className="size-[23px]" />
            </span>
            <div className="min-w-0">
              <h4 className="font-display text-xl leading-[1.1] font-semibold tracking-[-0.04em]">
                {t(entry.title)}
              </h4>
              <p className="mt-1 text-[14.5px] leading-[1.42] text-pretty text-quiet">
                {t(entry.body)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Sends the terminal's address to somebody's own computer, through whatever
 * they already use for that. It carries their affiliate, whose link was opened
 * on the phone and would otherwise not count over there.
 */
function ContinueOnComputer() {
  const { t } = useTranslation()
  const url = terminalLink(window.location.origin, useAffiliate())

  const send = async () => {
    if (typeof navigator.share === 'function') {
      track('desktop_invite_shared', { method: 'native_share' })
      // Closing the share sheet rejects. There is nothing to repair.
      await navigator.share({ title: 'Pairlens', url }).catch(() => {})
      return
    }
    track('desktop_invite_shared', { method: 'copy_link' })
    await navigator.clipboard.writeText(url).then(
      () => toast.success(t('mobile.desktopInvite.linkCopied')),
      // Nothing left but to show it.
      () => toast(url),
    )
  }

  return (
    <BigButton className="mt-4" onClick={() => void send()} tone="primary">
      <Share aria-hidden className="size-5" />
      {t('mobile.desktopInvite.continue')}
    </BigButton>
  )
}
