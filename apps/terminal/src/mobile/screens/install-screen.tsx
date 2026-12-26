// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How to put Pairlens on the Home Screen of this phone.
 *
 * The steps come first and stand at the top, because the browser's own menu
 * and share sheet cover the lower half of the screen while they are followed.
 * Under them a drawn phone plays the same steps. Pressing a step shows its
 * picture and holds it.
 *
 * What it says about storage was checked in December 2026:
 *   - an app on an iPhone's Home Screen has its own storage, and only cookies
 *     are copied into it (webkit.org/blog/14787). Pairlens keeps nothing in
 *     cookies, so the app starts empty
 *   - Safari deletes what a site saved after seven days of use without a
 *     visit, and leaves Home Screen apps alone (webkit.org/tracking-prevention)
 *   - on Android the app is the browser with another face, and shares it all
 */
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  Archive,
  Download,
  Ellipsis,
  EllipsisVertical,
  FolderCheck,
  Link2,
  Maximize,
  Menu,
  Pause,
  Play,
  Plug,
  Share,
  SquarePlus,
  UserRound,
  X,
} from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { markHintOver } from '../install/hint-pacing'
import { AppIcon, InstallFilm } from '../install/install-film'
import { promptInstall, useInstallWay } from '../install/install-prompt'
import { INSTALL_STEPS, scenesOf } from '../install/install-steps'
import { isSafari, startsEmpty } from '../install/install-way'
import { useOverlayMotion } from '../primitives/full-screen-overlay'
import { BLOCK_TITLE, BigButton, IconButton } from '../primitives/phone-kit'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import type { InstallWay } from '../install/install-way'
import type { Step, StepIcon } from '../install/install-steps'
import { track } from '@/lib/analytics-events'
import { hasAppServer } from '@/lib/auth-client'
import { fitTitle } from '@/lib/fit-title'
import { haptic } from '@/lib/haptics'
import { toast } from '@/lib/messages'

const TITLE = { size: 58, width: 270, height: 101, leading: 0.86 }
/** One step: the next thing opens, the finger comes, presses, lets go. */
const STEP_MS = 2300
const LANDED_MS = 3400

export type InstallGuideFrom = 'hint' | 'settings' | 'search'

export default memo(function InstallScreen({
  from,
  onClose,
}: {
  from: InstallGuideFrom
  onClose: () => void
}) {
  const { t } = useTranslation()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const leave = useOverlayMotion(rootRef, onClose)
  const way = useInstallWay()
  // Android tells us when it is done, and the way is gone from then on.
  const [asked] = useState(way)
  const title = t(way ? 'mobile.install.title' : 'mobile.install.doneTitle')

  useEffect(() => {
    markHintOver()
    if (asked) track('install_guide_opened', { from, way: asked })
  }, [asked, from])

  return (
    <div
      aria-label={title}
      className="pl-overlay fixed inset-x-0 top-0 z-[60] bg-background"
      ref={rootRef}
      role="dialog"
      style={{ bottom: 'var(--pl-tabbar-total)' }}
    >
      <div className="h-full overflow-y-auto overscroll-contain">
        <div className="bg-field-cyan px-3 pt-[calc(var(--pl-safe-top)+14px)] pb-6 text-ink">
          <h2
            className="max-w-[calc(100%-56px)] pl-1 font-display leading-[0.86] font-bold tracking-[-0.075em] text-balance"
            style={{ fontSize: fitTitle(title, TITLE) }}
          >
            {title}
          </h2>
          {way ? (
            <Guide key={way} way={way} />
          ) : (
            <>
              <Lead>{t('mobile.install.doneBody')}</Lead>
              <div className="mt-6">
                <InstallFilm playing scene="home" way={asked ?? 'in-app'} />
              </div>
            </>
          )}
        </div>
        {way ? <Reasons way={way} /> : null}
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

function Lead({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 px-1 text-[17px] leading-[1.36] font-medium text-pretty">
      {children}
    </p>
  )
}

function Guide({ way }: { way: InstallWay }) {
  const { t } = useTranslation()
  const steps = INSTALL_STEPS[way]
  const scenes = scenesOf(way)
  const filmRef = useRef<HTMLDivElement | null>(null)
  const [at, setAt] = useState(0)
  const [held, setHeld] = useState(false)
  const still = useReducedMotion() ?? false
  const seen = useSeen(filmRef)
  const playing = !held && !still && seen
  const moves = scenes.length > 1
  const scene = scenes[at] ?? 'home'

  useEffect(() => {
    if (!playing || !moves) return
    const timer = window.setTimeout(
      () => setAt((now) => (now + 1) % scenes.length),
      scene === 'home' ? LANDED_MS : STEP_MS,
    )
    return () => window.clearTimeout(timer)
  }, [playing, moves, at, scene, scenes.length])

  const show = useCallback((step: number) => {
    haptic('selection')
    setAt(step)
    setHeld(true)
  }, [])

  return (
    <>
      {way === 'android-prompt' ? <AndroidAsk /> : null}
      {way === 'in-app' ? <OpenElsewhere /> : null}
      {steps.length > 0 ? (
        <Steps
          at={Math.min(at, steps.length - 1)}
          onShow={show}
          steps={steps}
        />
      ) : null}
      <div className="relative mt-4" ref={filmRef}>
        <InstallFilm playing={playing} scene={scene} way={way} />
        {moves && !still ? (
          <IconButton
            className="absolute right-0 bottom-0 bg-ink text-cream"
            icon={held ? Play : Pause}
            label={t(held ? 'mobile.install.play' : 'mobile.install.pause')}
            onClick={() => setHeld((now) => !now)}
          />
        ) : null}
      </div>
    </>
  )
}

/** Most of the drawing is in sight, or as much of it as the screen can show. */
function useSeen(ref: RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!ref.current) return
    const observer = new IntersectionObserver(
      ([entry]) => setSeen(Boolean(entry && entry.intersectionRatio >= 0.6)),
      { threshold: [0, 0.6] },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref])
  return seen
}

const STEP_ICONS: Record<Exclude<StepIcon, 'pairlens'>, LucideIcon> = {
  menu: Menu,
  dots: Ellipsis,
  'dots-upright': EllipsisVertical,
  share: Share,
  plus: SquarePlus,
  install: Download,
}

function Steps({
  steps,
  at,
  onShow,
}: {
  steps: Array<Step>
  at: number
  onShow: (step: number) => void
}) {
  const { t } = useTranslation()
  const listRef = useRef<HTMLOListElement | null>(null)
  const firstRef = useRef(at)

  // One solid block that walks to the step the film is at. It is simply there
  // at the first one: growing into place would leave light text on cyan.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    if (at !== firstRef.current) list.dataset.walks = ''
    const place = () => {
      const step = list.querySelectorAll('li').item(at)
      list.style.setProperty('--walker-y', `${step.offsetTop}px`)
      list.style.setProperty('--walker-h', `${step.offsetHeight}px`)
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(list)
    return () => observer.disconnect()
  }, [at])

  return (
    <ol className="install-steps mt-3.5" ref={listRef}>
      <span aria-hidden className="install-walker" role="presentation" />
      {steps.map((step, i) => (
        <li
          aria-current={i === at ? 'step' : undefined}
          className="install-step"
          key={step.scene}
        >
          <button
            className="flex min-h-[52px] w-full items-center gap-3 py-1.5 pr-1.5 pl-3.5 text-left"
            onClick={() => onShow(i)}
            type="button"
          >
            <b
              aria-hidden
              className="w-4 shrink-0 font-display text-[22px] leading-none font-bold tracking-[-0.05em]"
            >
              {i + 1}
            </b>
            <span className="min-w-0 flex-1">
              <StepText step={step} />
              {step.hint ? (
                <span className="mt-0.5 block text-[13px] leading-[1.25] font-medium">
                  {t(step.hint, {
                    button: t('mobile.install.buttons.openAsApp'),
                  })}
                </span>
              ) : null}
            </span>
            <StepMark current={i === at} icon={step.icon} />
          </button>
        </li>
      ))}
    </ol>
  )
}

/** The name of the button is what the reader looks for, so it stands out. */
function StepText({ step }: { step: Step }) {
  const { t } = useTranslation()
  const className = 'block text-[16.5px] leading-[1.18]'
  if ('sentence' in step.text) {
    return (
      <span className={cn(className, 'font-medium')}>
        {t(step.text.sentence)}
      </span>
    )
  }
  const [before, after] = t('mobile.install.tap', { button: '\n' }).split('\n')
  return (
    <span className={cn(className, 'font-medium')}>
      {before}
      <b className="font-bold">{t(step.text.button)}</b>
      {after}
    </span>
  )
}

function StepMark({ icon, current }: { icon: StepIcon; current: boolean }) {
  if (icon === 'pairlens') return <AppIcon className="size-10" />
  const Icon = STEP_ICONS[icon]
  return (
    <span
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-[13px] transition-colors duration-200',
        current ? 'bg-cream text-ink' : 'bg-field-well text-ink',
      )}
    >
      <Icon aria-hidden className="size-5 stroke-[2.25]" />
    </span>
  )
}

/** Chrome on Android asks by itself, once somebody presses this. */
function AndroidAsk() {
  const { t } = useTranslation()
  const install = async () => {
    const accepted = await promptInstall().catch(() => false)
    track('install_prompt_answered', { accepted })
    if (accepted) haptic('success')
  }
  return (
    <>
      <Lead>{t('mobile.install.androidLead')}</Lead>
      <BigButton
        className="mt-4 bg-ink text-cream"
        onClick={() => void install()}
      >
        <Download aria-hidden className="size-5" />
        {t('mobile.install.installPairlens')}
      </BigButton>
    </>
  )
}

function OpenElsewhere() {
  const { t } = useTranslation()
  const copy = () => {
    const url = window.location.origin
    void navigator.clipboard.writeText(url).then(
      () => toast.success(t('mobile.install.linkCopied')),
      // Nothing left but to show it.
      () => toast(url),
    )
  }
  return (
    <>
      <Lead>{t('mobile.install.inAppLead')}</Lead>
      <BigButton className="mt-4 bg-ink text-cream" onClick={copy}>
        <Link2 aria-hidden className="size-5" />
        {t('mobile.install.copyLink')}
      </BigButton>
    </>
  )
}

function Reasons({ way }: { way: InstallWay }) {
  const { t } = useTranslation()
  return (
    <div className="px-4 pt-6 pb-8">
      <h3 className={BLOCK_TITLE}>{t('mobile.install.gains.title')}</h3>
      <ul className="mt-1">
        <Reason
          body={t('mobile.install.gains.screen.body')}
          fill="bg-field-gold"
          icon={Maximize}
          title={t('mobile.install.gains.screen.title')}
        />
        <Reason
          body={t('mobile.install.gains.icon.body')}
          fill="bg-field-magenta"
          icon={SquarePlus}
          title={t('mobile.install.gains.icon.title')}
        />
        {isSafari(way) ? (
          <Reason
            body={t('mobile.install.gains.keeps.body')}
            fill="bg-field-iris"
            icon={Archive}
            title={t('mobile.install.gains.keeps.title')}
          />
        ) : null}
      </ul>
      {way === 'in-app' ? null : (
        <>
          <h3 className={`${BLOCK_TITLE} mt-7`}>
            {t('mobile.install.moves.title')}
          </h3>
          {startsEmpty(way) ? (
            <>
              <p className="mt-2 text-[15px] leading-[1.42] text-pretty text-quiet">
                {t('mobile.install.moves.empty')}
              </p>
              <ul className="mt-1">
                {hasAppServer ? (
                  <Reason
                    body={t('mobile.install.moves.signIn.body')}
                    fill="bg-field-gold"
                    icon={UserRound}
                    title={t('mobile.install.moves.signIn.title')}
                  />
                ) : null}
                <Reason
                  body={t('mobile.install.moves.connect.body')}
                  fill="bg-field-orange"
                  icon={Plug}
                  title={t('mobile.install.moves.connect.title')}
                />
              </ul>
            </>
          ) : (
            <ul className="mt-1">
              <Reason
                body={t('mobile.install.moves.shared.body')}
                fill="bg-field-gold"
                icon={FolderCheck}
                title={t('mobile.install.moves.shared.title')}
              />
            </ul>
          )}
        </>
      )}
    </div>
  )
}

function Reason({
  icon: Icon,
  fill,
  title,
  body,
}: {
  icon: LucideIcon
  fill: string
  title: string
  body: string
}) {
  return (
    <li className="flex gap-3.5 py-[13px]">
      <span
        className={cn(
          'flex size-[46px] shrink-0 items-center justify-center rounded-[15px] text-ink',
          fill,
        )}
      >
        <Icon aria-hidden className="size-[23px]" />
      </span>
      <div className="min-w-0">
        <h4 className="font-display text-xl leading-[1.1] font-semibold tracking-[-0.04em]">
          {title}
        </h4>
        <p className="mt-1 text-[14.5px] leading-[1.42] text-pretty text-quiet">
          {body}
        </p>
      </div>
    </li>
  )
}
