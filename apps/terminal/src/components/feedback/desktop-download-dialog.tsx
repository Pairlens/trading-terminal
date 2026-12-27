// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Get the desktop app", shown only in the browser build.
 *
 * The browser build is a real, shipped surface (terminal.pairlens.finance), so
 * this is not a "download the real one" pitch. It is the honest list of things
 * a browser tab cannot do, and nothing more, each acted out in a small scene
 * (`desktop-scenes.tsx`) that plays on its own until you pick one.
 *
 * Each is verifiable in this repo rather than aspirational: the venues that
 * refuse browsers are read off the connectors themselves, the wake lock is
 * `awake.rs`, close-to-background is a Rust setting with no browser
 * counterpart, and a browser throttles then suspends a tab you are not looking
 * at. The machine's own OS gets the big button; the other builds stay one
 * small click away, because people do download for a second machine.
 */

import { useEffect, useMemo, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { Download, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { SCENES, Scene, SceneStage } from './desktop-scenes'
import type { CSSProperties } from 'react'
import type { SceneId, SceneVenue } from './desktop-scenes'
import type { AssetClass } from '@pairlens/market-engine'
import type { DesktopBuild } from '@/lib/desktop-download'
import { OS_ICON } from '@/components/feedback/os-icons'
import { track } from '@/lib/analytics-events'
import {
  DESKTOP_BUILDS,
  REPO_URL,
  detectOs,
  downloadAsset,
} from '@/lib/desktop-download'
import { fitTitle } from '@/lib/fit-title'
import { useMarketData } from '@/lib/market-data-provider'
import { openExternalUrl } from '@/lib/platform'

type DesktopDownloadDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What somebody ran into on the way here. The scenes start with it. */
  scene?: SceneId | null
}

/** Spelled out so the keys stay greppable. */
const COPY: Record<SceneId, { title: string; detail: string }> = {
  web: {
    title: 'desktopCta.benefits.web.title',
    detail: 'desktopCta.benefits.web.detail',
  },
  venues: {
    title: 'desktopCta.benefits.venues.title',
    detail: 'desktopCta.benefits.venues.detail',
  },
  bots: {
    title: 'desktopCta.benefits.bots.title',
    detail: 'desktopCta.benefits.bots.detail',
  },
  alerts: {
    title: 'desktopCta.benefits.alerts.title',
    detail: 'desktopCta.benefits.alerts.detail',
  },
  sleep: {
    title: 'desktopCta.benefits.sleep.title',
    detail: 'desktopCta.benefits.sleep.detail',
  },
  windows: {
    title: 'desktopCta.benefits.windows.title',
    detail: 'desktopCta.benefits.windows.detail',
  },
  keychain: {
    title: 'desktopCta.benefits.keychain.title',
    detail: 'desktopCta.benefits.keychain.detail',
  },
}

export function DesktopDownloadDialog({
  open,
  onOpenChange,
  scene,
}: DesktopDownloadDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="deskapp block max-h-[calc(100dvh-2rem)] w-[min(1180px,calc(100vw-2rem),calc((100dvh-2rem)*1.464))] max-w-none overflow-x-clip overflow-y-auto rounded-[26px] p-0 max-md:w-[calc(100vw-1.5rem)] sm:max-w-none"
        showCloseButton={false}
      >
        <DesktopApp from={scene ?? null} />
      </DialogContent>
    </Dialog>
  )
}

function DesktopApp({ from }: { from: SceneId | null }) {
  const { t } = useTranslation()
  const currentOs = detectOs()
  const primaryBuild = DESKTOP_BUILDS.find((build) => build.os === currentOs)
  const otherBuilds = DESKTOP_BUILDS.filter((build) => build !== primaryBuild)
  const PrimaryIcon = primaryBuild ? OS_ICON[primaryBuild.os] : Download

  const download = (build: DesktopBuild, asset: string) => {
    track('desktop_download_clicked', {
      os: build.os,
      current_os: currentOs ?? 'unknown',
      asset,
    })
    void openExternalUrl(downloadAsset(asset))
  }

  const title = t('desktopCta.title')
  return (
    <div className="da-frame">
      <div
        className="da-say"
        style={
          {
            '--big': fitTitle(title, {
              size: 80,
              width: 412,
              height: 310,
              leading: 0.94,
            }),
          } as CSSProperties
        }
      >
        <p className="pr-10 text-[15px] font-semibold">
          {t('desktopCta.eyebrow')}
        </p>
        <DialogClose
          aria-label={t('common.close')}
          className="absolute top-4 right-4 grid size-9 place-items-center rounded-chip hover:bg-ink/10 [&_svg]:size-[18px]"
        >
          <XIcon strokeWidth={2} />
        </DialogClose>

        <div>
          <DialogTitle className="font-bold">{title}</DialogTitle>
          <DialogDescription className="da-what">
            {t('desktopCta.description')}
          </DialogDescription>

          {primaryBuild ? (
            <>
              <button
                className="da-get"
                onClick={() =>
                  download(primaryBuild, primaryBuild.primary.asset)
                }
                type="button"
              >
                <PrimaryIcon className="size-5" />
                {t('desktopCta.downloadFor', { os: t(primaryBuild.nameKey) })}
              </button>
              <p className="da-links">
                <span className="font-medium">
                  {t(primaryBuild.primary.labelKey, {
                    defaultValue: primaryBuild.primary.label,
                  })}
                </span>
                {primaryBuild.alternates.map((alternate) => (
                  <button
                    key={alternate.asset}
                    onClick={() => download(primaryBuild, alternate.asset)}
                    type="button"
                  >
                    {t(alternate.labelKey, { defaultValue: alternate.label })}
                  </button>
                ))}
              </p>
            </>
          ) : null}
          <p className="da-links">
            {primaryBuild ? (
              <span className="font-medium">
                {t('desktopCta.otherPlatforms')}
              </span>
            ) : null}
            {otherBuilds.map((build) => (
              <button
                key={build.os}
                onClick={() => download(build, build.primary.asset)}
                type="button"
              >
                {t(build.nameKey)}
              </button>
            ))}
          </p>
          <p className="da-note-line">
            {t('desktopCta.sourceNote')}{' '}
            <button
              className="font-semibold underline underline-offset-4 hover:decoration-2"
              onClick={() =>
                void openExternalUrl(`${REPO_URL}/releases/latest`)
              }
              type="button"
            >
              {t('desktopCta.releaseNotes')}
            </button>
          </p>
        </div>
      </div>
      <Show from={from} />
    </div>
  )
}

const EXCHANGES: ReadonlySet<AssetClass> = new Set<AssetClass>([
  'crypto-spot',
  'crypto-perp',
  'stocks',
  'prediction',
])

/** One scene after the other until you pick one. */
function Show({ from }: { from: SceneId | null }) {
  const { t, i18n } = useTranslation()
  const still = useReducedMotion()
  const { availableMarkets } = useMarketData()
  // The chains are not in it: a browser reaches all of them, and they are
  // counted nowhere else as venues.
  const venues = useMemo<Array<SceneVenue>>(
    () =>
      availableMarkets
        .filter((m) => m.assetClasses.some((cls) => EXCHANGES.has(cls)))
        .map((m) => ({
          id: m.marketId,
          name: m.displayName,
          icon: m.iconUrl,
          appOnly: Boolean(m.requiresDesktop),
        })),
    [availableMarkets],
  )
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      SCENES.findIndex(({ id }) => id === from),
    ),
  )
  // Goes up when the scene that is on is pressed again, so it starts over.
  const [run, setRun] = useState(0)
  const [picked, setPicked] = useState(false)

  const scene = SCENES[at]
  useEffect(() => {
    if (picked || still) return
    const timer = setTimeout(
      () => setAt((now) => (now + 1) % SCENES.length),
      scene.ms,
    )
    return () => clearTimeout(timer)
  }, [picked, still, scene])

  const only = venues.filter((venue) => venue.appOnly)
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' })
  const name = Math.min(
    ...SCENES.map(({ id }, i) =>
      fitTitle(t(COPY[id].title), {
        size: 24,
        width: i === 0 ? 630 : 300,
        height: 26,
      }),
    ),
  )
  return (
    <div
      className="da-show"
      style={{ '--scene': scene.fill, '--name': name } as CSSProperties}
    >
      <SceneStage>
        <Scene id={scene.id} key={`${scene.id}:${run}`} venues={venues} />
      </SceneStage>
      <div className="da-names">
        <p aria-live={picked ? 'polite' : 'off'} className="da-detail">
          <span key={scene.id}>
            {t(COPY[scene.id].detail, {
              total: venues.length,
              venues: list.format(only.map((venue) => venue.name)),
            })}
          </span>
        </p>
        {SCENES.map(({ id }, i) => (
          <button
            aria-pressed={i === at}
            // An odd one out: the first has a row to itself.
            data-wide={i === 0 ? '' : undefined}
            key={id}
            onClick={() => {
              setPicked(true)
              setAt(i)
              setRun((now) => now + 1)
            }}
            type="button"
          >
            {t(COPY[id].title)}
          </button>
        ))}
      </div>
    </div>
  )
}
