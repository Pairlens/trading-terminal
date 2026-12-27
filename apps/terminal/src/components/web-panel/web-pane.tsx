// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A website on the board, next to what you are trading.
 *
 * It is opened about something rather than at an address: "X about DOGE". While
 * it follows the chart, another pair on the chart is another search on the
 * page. What the page then says is read back into the terminal as two things
 * and no more: the instruments it names, as chips under it, and when the post
 * you are reading was written, as a mark on the chart.
 *
 * Desktop only. A site here is a real browser window laid over this panel
 * (`lib/web-panel/pages.ts`). A browser tab has only an iframe, and the sites
 * people put here all refuse to be in one.
 */
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react'
import { PictureInPicture2, Pin, PinOff, Play } from 'lucide-react'
import { useRouterState } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { AddressRow } from './address-row'
import { FakeNotice } from './fake-notice'
import { PageFoot } from './page-foot'
import { PageMenu } from './page-menu'
import { SiteLogo } from './site-logo'
import { KeyNote } from './key-note'
import { OnItsWay, StartPage } from './start-page'
import { Typing } from './typing'
import { flyIntoTab } from './fly-into-tab'
import { isPanelPair, useBoardPair, useSubject } from './use-subject'
import { usePageCoins } from './use-page-coins'
import { usePageForAssistant } from './use-page-for-assistant'
import { useWindowTitle } from './use-window-title'
import type { KeyboardEvent } from 'react'
import type { Look, SiteId } from '@/lib/web-panel/sites'
import type { Suggestion } from '@/lib/web-panel/address'
import {
  NoticePile,
  NoticeTiles,
  NoticeWindow,
  PaneNotice,
  PaneNoticeButton,
} from '@/components/panes/pane-notice'
import { PaneDesktopOnly } from '@/components/layout/pane-desktop-only'
import { SITES, isSiteId } from '@/lib/web-panel/sites'
import { askAssistant } from '@/stores/assistant-store'
import { findPane } from '@/lib/layout/moves'
import { isStandalone } from '@/lib/platform'
import { postBeingRead } from '@/lib/web-panel/reading'
import {
  asksForKey,
  samePlace,
  siteAt,
  suggestionsFor,
} from '@/lib/web-panel/address'
import { detectOs } from '@/lib/desktop-download'
import { showMark, takeMark } from '@/lib/web-panel/reading-mark'
import { track } from '@/lib/analytics-events'
import { useLayout } from '@/lib/layout/context'
import { usePaneContext } from '@/lib/layout/pane-context'
import { toast } from '@/lib/messages'
import { useWebMemory } from '@/stores/web-memory-store'
import { useWebPages, webPages } from '@/lib/web-panel/pages'

/** On a page this long, it was a visit and not a way through. */
const VISIT_MS = 5000

export function WebPane() {
  if (!isStandalone) {
    return (
      <PaneDesktopOnly
        art={
          <NoticePile>
            {Object.values(SITES).map(({ id }) => (
              <SiteLogo key={id} site={id} className="size-full" />
            ))}
          </NoticePile>
        }
        scene="web"
        titleKey="webPane.desktopOnlyTitle"
        descriptionKey="webPane.desktopOnlyDescription"
      />
    )
  }
  return <WebPaneNative />
}

/** Windows lets any app ask for a security key. */
const noKeys = detectOs() !== 'windows'

const isLook = (value: unknown): value is Look =>
  value === 'ticker' || value === 'name' || value === 'contract'

/**
 * What a panel was asked to show, kept with the board: a site that follows
 * what the panel is about, or one address. Where somebody goes from there is
 * theirs and stays on the device.
 */
function useAsked() {
  const { site, url, look, about } = usePaneContext().overrides ?? {}
  return {
    site: isSiteId(site) ? site : null,
    url: typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null,
    look: isLook(look) ? look : null,
    /** The pair it stays on. Without one it follows the chart. */
    about: isPanelPair(about) ? about : null,
  }
}

function WebPaneNative() {
  const { t } = useTranslation()
  const { paneId, resolvedPair, setPaneOverride, clearPaneOverride } =
    usePaneContext()
  const asked = useAsked()
  const { layout } = useLayout()
  /** Not while it is still in somebody's hand. */
  const placed = findPane(layout, paneId) !== null
  const { site, look } = asked
  const boardPair = useBoardPair()
  const chartPair = resolvedPair ?? boardPair
  const pair = asked.about ?? chartPair
  const subject = useSubject(pair)
  const page = useWebPages((state) => state.pages[paneId])
  const inCorner = useWebPages((state) => state.corner?.id === paneId)

  const [over, setOver] = useState<'sites' | 'typing' | null>(null)
  const [typed, setTyped] = useState('')
  const [at, setAt] = useState(0)

  // ── What it should be showing ───────────────────────────────────────

  const addressOf = useCallback(
    (id: SiteId, how: Look | null) =>
      subject ? SITES[id].about(subject, how ?? undefined) : SITES[id].home,
    [subject],
  )
  const want = site ? addressOf(site, look) : asked.url
  /** What the page is there for. When it changes, so does the page. */
  const purpose = site
    ? `${site}|${look ?? ''}|${subject?.key ?? ''}`
    : `url|${asked.url ?? ''}`

  const follow = useEffectEvent(() => {
    if (!want) return
    const open = webPages.get(paneId)
    if (open?.follows === purpose) return
    if (open && site) {
      // Following a link away from the site is going somewhere. A new pair on
      // the chart does not take that page out of somebody's hands.
      const [before] = (open.follows ?? '').split('|')
      if (before === site && siteAt(open.url)?.id !== site) return
    }
    const last = useWebMemory.getState().last[paneId]
    const url = !open && last?.follows === purpose ? last.url : want
    void webPages.open(paneId, url, purpose)
  })
  const opens = placed && want !== null
  useEffect(() => {
    if (opens) follow()
  }, [purpose, opens, page === undefined])

  /** Nothing to show: never asked, or the site has nothing about this. */
  const starts = !page || (site !== null && want === null)

  // ── Going somewhere ─────────────────────────────────────────────────

  const goToSite = useCallback(
    (id: SiteId, how: Look | null, logo?: Element | null) => {
      setOver(null)
      const url = addressOf(id, how)
      setPaneOverride('site', id)
      if (how) setPaneOverride('look', how)
      else clearPaneOverride('look')
      clearPaneOverride('url')
      if (!url) return
      track('web_page_opened', { site: id, from: how ? 'look' : 'site' })
      void webPages.open(
        paneId,
        url,
        `${id}|${how ?? ''}|${subject?.key ?? ''}`,
      )
      if (logo) flyIntoTab(logo, paneId)
    },
    [addressOf, clearPaneOverride, paneId, setPaneOverride, subject],
  )

  const goTo = useCallback(
    (url: string, from: 'address' | 'search' | 'saved' | 'fake') => {
      setOver(null)
      setPaneOverride('url', url)
      clearPaneOverride('site')
      clearPaneOverride('look')
      track('web_page_opened', { site: siteAt(url)?.id ?? 'other', from })
      void webPages.open(paneId, url, `url|${url}`).then(() => {
        webPages.step(paneId, 'focus')
      })
    },
    [clearPaneOverride, paneId, setPaneOverride],
  )

  const openSite = page ? (siteAt(page.url)?.id ?? null) : null
  const suggestions = useMemo(
    () => (over === 'typing' ? suggestionsFor(typed, openSite) : []),
    [over, typed, openSite],
  )
  const pick = (suggestion: Suggestion) =>
    goTo(suggestion.url, suggestion.kind === 'address' ? 'address' : 'search')

  const setTyping = (typing: boolean) => {
    if (typing) setTyped(page && !page.fake ? page.url : '')
    setAt(0)
    setOver(typing ? 'typing' : null)
  }
  const onTypeKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setTyping(false)
      event.currentTarget.blur()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const chosen = suggestions.at(at)
      if (chosen) pick(chosen)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const by = event.key === 'ArrowDown' ? 1 : -1
      setAt((now) => Math.max(0, Math.min(now + by, suggestions.length - 1)))
    }
  }

  // Pressing anything else is a change of mind.
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!over) return
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOver(null)
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOver(null)
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', escape)
    }
  }, [over])

  // ── The page itself ─────────────────────────────────────────────────

  const stage = useRef<HTMLDivElement>(null)
  const staged = !starts
  useEffect(() => {
    const element = stage.current
    if (!staged || !element) return
    return webPages.attach(paneId, element)
  }, [staged, paneId])

  const windowTitle = useWindowTitle(
    paneId,
    page?.windowed != null,
    subject,
    pair,
  )
  // The address that is on screen. The one being gone to changes while this
  // board still stands, and would make the next page the home of this one.
  const pathname = useRouterState({
    select: (s) => (s.resolvedLocation ?? s.location).pathname,
  })
  useEffect(() => webPages.livesOn(paneId, pathname), [paneId, pathname])

  // Where it is, for the next time this board is opened.
  const isOn = useWebMemory((state) => state.isOn)
  const visit = useWebMemory((state) => state.visit)
  const settled = page && !page.loading && !page.fake && !page.failed
  const here = settled && !page.windowed ? page.url : null
  const title = page?.title ?? ''
  const icon = page?.icon ?? ''
  const follows = page?.follows ?? null
  useEffect(() => {
    if (here) isOn(paneId, { url: here, title, icon, follows })
  }, [here, title, icon, follows, paneId, isOn])
  useEffect(() => {
    // A search is one press away already. What it led to is worth keeping.
    if (!here || !title || (want && site && samePlace(want, here))) return
    const timer = setTimeout(() => visit({ url: here, title, icon }), VISIT_MS)
    return () => clearTimeout(timer)
  }, [here, title, icon, want, site, visit])

  // ── What it says about the market ───────────────────────────────────

  const reading = starts || page.fake ? null : page.reading
  const coins = usePageCoins(reading, subject)
  const markOn = useWebMemory((state) => state.mark)
  const setMark = useWebMemory((state) => state.setMark)
  const post = reading && !over ? postBeingRead(reading) : null
  const about = subject?.key ?? null
  const writtenAt = post?.at ?? null
  const from = page?.url ?? ''
  useEffect(() => {
    if (markOn && writtenAt !== null && about) {
      showMark({ from: paneId, about, at: writtenAt, url: from })
    } else takeMark(paneId)
  }, [markOn, writtenAt, about, paneId, from])
  useEffect(() => () => takeMark(paneId), [paneId])

  usePageForAssistant(
    paneId,
    Boolean(page && !starts && !page.fake && !page.failed && !page.windowed),
  )
  const ask = () => {
    if (!page) return
    track('web_page_asked')
    askAssistant(t('webPane.askFor', { address: page.url }))
  }

  // ── Drawing it ──────────────────────────────────────────────────────

  const asSentence =
    page && site && subject && siteAt(page.url)?.id === site
      ? {
          site: SITES[site],
          subject,
          stays: asked.about !== null,
          look,
          onLook: (how: Look) => goToSite(site, how),
          onFollow: () => clearPaneOverride('about'),
          onStay: () => {
            if (!pair) return
            const { pairKey, market } = pair
            setPaneOverride('about', { pairKey, market })
          },
        }
      : null

  const start = (
    <StartPage
      subject={subject}
      other={!starts}
      onSite={(id, logo) => goToSite(id, null, logo)}
      onPage={(entry) => goTo(entry.url, 'saved')}
    />
  )

  return (
    <div ref={root} className="flex h-full min-h-0 flex-col">
      <AddressRow
        page={starts ? undefined : page}
        sentence={asSentence}
        typing={over === 'typing'}
        typed={over === 'typing' || !page ? typed : page.url}
        onTyped={(text) => {
          setTyped(text)
          setAt(0)
        }}
        onType={setTyping}
        onTypeKey={onTypeKey}
        sitesOpen={over === 'sites'}
        onSites={() => setOver(over === 'sites' ? null : 'sites')}
        onBack={() =>
          page?.fake
            ? webPages.leaveFake(paneId)
            : webPages.step(paneId, 'back')
        }
        onForward={() => webPages.step(paneId, 'forward')}
        onReload={() => webPages.step(paneId, 'reload')}
      >
        <PageMenu
          page={starts ? undefined : page}
          onAsk={ask}
          onWindow={() => {
            track('web_window_opened')
            void webPages
              .toWindow(paneId, windowTitle)
              .catch(() => toast.error(t('webPane.failed')))
          }}
        />
      </AddressRow>

      <div className="relative min-h-0 flex-1">
        {staged && (
          <div ref={stage} data-web-stage="" className="absolute inset-0">
            {page.still && (
              <img
                src={page.still}
                alt=""
                draggable={false}
                className="size-full object-cover object-left-top"
              />
            )}
          </div>
        )}
        {staged && page.fake && (
          <div className="absolute inset-0">
            <FakeNotice
              fake={page.fake}
              onReal={() => {
                track('web_fake_stopped', { then: 'real' })
                goTo(`https://${page.fake?.real}/`, 'fake')
              }}
              onAnyway={() => {
                track('web_fake_stopped', { then: 'anyway' })
                void webPages.openAnyway(paneId)
              }}
            />
          </div>
        )}
        {staged && page.failed && (
          <div className="absolute inset-0 flex">
            <PaneNotice
              art={<NoticeWindow />}
              title={t('webPane.failed')}
              body={t('webPane.failedBody')}
            >
              <PaneNoticeButton
                onClick={() =>
                  void webPages.open(paneId, page.url, page.follows)
                }
              >
                {t('webPane.reload')}
              </PaneNoticeButton>
            </PaneNotice>
          </div>
        )}
        {staged && (inCorner || page.windowed) && (
          <div className="absolute inset-0 flex bg-card">
            <PaneNotice
              art={
                page.windowed ? (
                  <NoticeWindow />
                ) : (
                  <NoticeTiles
                    a={{ fill: 'bg-raised text-foreground', icon: Play }}
                    b={{ fill: 'bg-cream', icon: PictureInPicture2 }}
                  />
                )
              }
              title={t(page.windowed ? 'webPane.inWindow' : 'webPane.inCorner')}
            >
              <PaneNoticeButton
                onClick={() =>
                  void (page.windowed
                    ? webPages.fromWindow(paneId)
                    : webPages.leaveCorner())
                }
              >
                {t('webPane.bringBack')}
              </PaneNoticeButton>
              {page.windowed && (
                <PaneNoticeButton
                  quiet
                  aria-pressed={page.windowed.onTop}
                  onClick={() =>
                    webPages.windowOnTop(paneId, !page.windowed?.onTop)
                  }
                >
                  {page.windowed.onTop ? <Pin /> : <PinOff />}
                  {t(
                    page.windowed.onTop
                      ? 'webPane.staysOnTop'
                      : 'webPane.goesUnder',
                  )}
                </PaneNoticeButton>
              )}
            </PaneNotice>
          </div>
        )}
        {(starts || over === 'sites') && (
          <div className="absolute inset-0 bg-card">
            {want !== null && !page && !over ? (
              <OnItsWay site={site} url={want} />
            ) : (
              start
            )}
          </div>
        )}
        {over === 'typing' && (typed.trim() !== '' || !starts) && (
          <div className="absolute inset-0 bg-card">
            <Typing
              suggestions={suggestions}
              at={at}
              onPick={pick}
              before={before(typed)}
              onPage={(entry) => goTo(entry.url, 'saved')}
            />
          </div>
        )}
      </div>

      {staged && !over && !page.windowed && noKeys && asksForKey(page.url) && (
        <KeyNote />
      )}
      {!starts && !over && !page.fake && !inCorner && !page.windowed && (
        <PageFoot
          read={reading !== null}
          expected={site !== null}
          coins={coins}
          subject={subject}
          mark={post && about ? markOn : null}
          onMark={() => setMark(!markOn)}
          onCorner={
            reading?.video
              ? () => {
                  track('web_corner_opened', { by: 'button' })
                  void webPages.toCorner(paneId)
                }
              : null
          }
        />
      )}
    </div>
  )
}

/** Pages somebody was on that match what is being typed. */
function before(typed: string) {
  const { kept, visited } = useWebMemory.getState()
  const words = typed.trim().toLowerCase()
  const all = [
    ...kept,
    ...visited.filter((page) => !kept.some((k) => k.url === page.url)),
  ]
  const matching = /^https?:/.test(words)
    ? all
    : all.filter(
        (page) =>
          page.title.toLowerCase().includes(words) ||
          page.url.toLowerCase().includes(words),
      )
  return matching.slice(0, 5)
}
