// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Going from one page to another. The link that was pressed opens into the next
// page: a shape in the colour of that page grows out of it until it is the whole
// screen, the page is there by then, and its first words land on it. Going back
// closes the page into the link it came out of. The top bar stays where it is
// and changes colour as the shape passes over it. The styles are in
// styles/page-turn.css.
//
// The shape is drawn on the page that is being left, so it answers the press at
// once and covers the wait for the next one. From one article of the docs to
// another only the article changes: scripts/docs-turn.ts.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { ground } from '@pairlens/design-system/classes'
import { landLaunch, liftLaunch } from './launch-button'
import { liftLogo, travellerTo } from './logo-flight'
import type { Field } from '@pairlens/design-system/classes'
import type { Flight } from './logo-flight'
import type { TransitionBeforePreparationEvent } from 'astro:transitions/client'
import type { Page } from '@/lib/pages'
import { isDocs, isInside, pageAt } from '@/lib/pages'

/** How long a page takes to open out of its link, and to close into it. */
const OPEN = 420
const CLOSE = 380
/** The colour is there. What is on the page comes through it in this time. */
const CLEAR = 240
/** The shape is back at the link, and lets go of it. */
const FADE = 140
/** After this the wait needs a word. */
const SLOW = 500

const SETTLE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const ARRIVE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const DROP = 'cubic-bezier(0.2, 1.3, 0.4, 1)'
const POUR = 'cubic-bezier(0.3, 0.6, 0.2, 1)'

export type Spot = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>
/** A page that was in the menu of a phone or in a panel of the top bar. Both are
 * closed again when the reader comes back, so this finds the button of it. */
type Opener = Spot | string | undefined

/** The corners of a link, and of the shape while it is on its way. The one
 * next to the link stays small, like the corner of a speech bubble that points
 * at who is talking. */
const CORNER = 12
const ROUND = 72
const TAIL = 6

/** The shape on its way from a spot to the whole screen, as clip paths. It gets
 * wide a little before it gets tall. */
export function shapes(
  { left, top, right, bottom }: Spot,
  { width, height }: { width: number; height: number },
  steps = 12,
): Array<string> {
  // Far enough out for the round corners to be off the screen.
  const over = ROUND * 0.3
  const tail = [
    ['top', top + bottom < height],
    ['left', left + right < width],
  ] as const
  return Array.from({ length: steps + 1 }, (_, step) => {
    const k = step / steps
    const wide = Math.min(1, k * 1.15)
    const tall = k ** 1.25
    const go = (from: number, share: number) => from + (-over - from) * share
    const edges = [
      go(top, tall),
      go(width - right, wide),
      go(height - bottom, tall),
      go(left, wide),
    ]
    const grown = Math.min(1, k * 4)
    const round = CORNER + (ROUND - CORNER) * grown
    const small = CORNER + (TAIL - CORNER) * grown
    const corners = [
      [true, true],
      [true, false],
      [false, false],
      [false, true],
    ].map(([up, start]) =>
      up === tail[0][1] && start === tail[1][1] ? small : round,
    )
    const px = (values: Array<number>) =>
      values.map((value) => `${value.toFixed(1)}px`).join(' ')
    return `inset(${px(edges)} round ${px(corners)})`
  })
}

const inMenu = (link: Element) => link.closest('.pds-menu-sheet') !== null

/** The button that a link is behind, as a selector. */
function buttonOf(link: Element): string | undefined {
  if (inMenu(link)) return '.pds-menu > summary'
  const panel = link.closest('.pds-drop')
  return panel ? `[aria-controls='${panel.id}']` : undefined
}

/** Where a link is on the screen. A page name in the phone's menu is as wide as
 * the menu, and only its words count. */
function spotOf(link: Element): Spot {
  if (inMenu(link)) {
    const words = document.createRange()
    words.selectNodeContents(link)
    return words.getBoundingClientRect()
  }
  // Of a link that breaks over two lines, the first one.
  return link.getClientRects()[0] ?? link.getBoundingClientRect()
}

/** Where the shape goes to, or comes from when there is no link. */
function placeOf(opener: Opener, elsewhere: number): Spot {
  if (typeof opener === 'string')
    opener = document.querySelector(opener)?.getClientRects()[0]
  return opener ?? middle(elsewhere)
}

const screen = () => ({ width: innerWidth, height: innerHeight })
const middle = (top: number): Spot => ({
  left: innerWidth / 2 - 60,
  right: innerWidth / 2 + 60,
  top,
  bottom: top + 44,
})

/** Puts something in the colours of a page. The dark ground belongs to the dark
 * mode, and the docs are in the light one. A theme's page has a colour of its
 * own. */
function wear(sheet: HTMLElement, { on }: Page) {
  if (on[0] === '#') {
    sheet.classList.add('pds-field')
    sheet.style.background = on
  } else {
    if (on === 'page') sheet.classList.add('dark')
    sheet.classList.add(...ground(on as Field | 'page').split(' '))
  }
}

/** The top bar once more, on the colour. It is over the real one, and in the
 * colours of its own page, so to the eye the bar stays and the page changes. */
function secondBar(): HTMLElement | undefined {
  const bar = document.querySelector<HTMLElement>('.pds-header')
  const copy = bar?.cloneNode(true) as HTMLElement | undefined
  copy?.removeAttribute('data-bar')
  copy?.querySelector('.pds-header-pill')?.remove()
  copy?.querySelector('[data-star]')?.removeAttribute('data-star')
  copy?.querySelector('details')?.removeAttribute('open')
  copy?.removeAttribute('data-dropped')
  copy?.querySelector('.pds-drop[data-open]')?.removeAttribute('data-open')
  copy
    ?.querySelector("[aria-expanded='true']")
    ?.setAttribute('aria-expanded', 'false')
  return copy
}

/** Where the real one is, from the top of the screen. */
function barTop(): number {
  const bar = document.querySelector('.pds-header-bar')
  return bar ? Math.max(-72, bar.getBoundingClientRect().top) : -72
}

/** The colour of a page over everything. */
function cover(page: Page, bar?: HTMLElement): HTMLElement {
  const sheet = document.createElement('div')
  sheet.className = 'page-turn'
  wear(sheet, page)
  sheet.inert = true
  if (bar) sheet.append(bar)
  document.body.append(sheet)
  return sheet
}

/** The pressed page is the current one from the moment it is pressed, and so is
 * the name of the panel it is in. */
function point(bar: HTMLElement, path: string) {
  const to = pageAt(path)
  for (const link of bar.querySelectorAll<HTMLAnchorElement>(
    '.pds-header-links a',
  )) {
    const here =
      link.origin === location.origin &&
      !link.hash &&
      pageAt(link.pathname) === to
    if (here) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  for (const panel of bar.querySelectorAll('.pds-drop'))
    panel.previousElementSibling?.toggleAttribute(
      'data-current',
      panel.querySelector('.pds-drop-pages [aria-current]') !== null,
    )
}

/** The first words of a page land on its colour: the question falls onto its
 * place, and the answer comes up under it. */
function land() {
  const heading = document.querySelector<HTMLElement>('.pds-heading, h1')
  if (!heading || heading.getBoundingClientRect().top > innerHeight) return
  const bubble = heading.querySelector<HTMLElement>('.pds-bubble')
  bubble?.animate(
    [
      { transform: 'translateY(-46px) rotate(-5deg) scale(0.86)' },
      { transform: 'none' },
    ],
    { duration: 560, easing: DROP, fill: 'backwards' },
  )
  const rest = bubble
    ? Array.from(heading.children).filter((part) => part !== bubble)
    : [heading]
  for (const part of rest)
    part.animate([{ transform: 'translateY(0.32em)' }, { transform: 'none' }], {
      duration: 620,
      delay: 40,
      easing: ARRIVE,
      fill: 'backwards',
    })
}

/** What a page of a plugin is called and which colour it opens on. There are
 * too many to list, so its `<main>` says it, and every link to it. So does a page
 * under /charts. */
function told(element: Element | null | undefined): Page | undefined {
  const { page, pageOn } = (element as HTMLElement | null)?.dataset ?? {}
  return page && pageOn ? { name: page, on: pageOn as Page['on'] } : undefined
}
/** The ones the reader has been on, for the way back to them. */
const met = new Map<string, Page>()

/** What every page came out of, by its place in the history. */
const openers = new Map<number, Opener>()
/** And its address. */
const paths = new Map<number, string>()
const placeNow = () => (history.state as { index?: number } | null)?.index ?? 0
/** The place of the page that is on the screen. */
let place = 0

/** Following a link to a part of the same page is a step as well. */
function openerAt(step: number): Opener {
  while (step > 0 && !openers.has(step)) step--
  return openers.get(step)
}

interface Turn {
  sheet: HTMLElement
  way: 'open' | 'close'
  /** What the page opens out of, or closes into. */
  opener: Opener
  /** The button that is on both pages, where it was on the old one. */
  launch: DOMRect | undefined
  /** The logo of a plugin, on its way to its page or home. */
  logo: Flight | undefined
}
let turn: Turn | undefined
/** The browser has already shown the way back itself: the swipe on a phone. */
let shown = false

/** No movement this time. */
export const isCalm = ({ navigationType }: TransitionBeforePreparationEvent) =>
  reducedMotion() || (navigationType === 'traverse' && shown)

const inSight = ({ top, bottom }: DOMRect) => bottom > 0 && top < innerHeight

function launchSpot(): DOMRect | undefined {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      ".pds-header [data-launch-terminal], [data-launch-terminal='hero']",
    ),
  )
    .filter((button) => getComputedStyle(button).visibility === 'visible')
    .map((button) => button.getBoundingClientRect())
    .find(inSight)
}

/** The waiting is long enough to be noticed. */
function say(sheet: HTMLElement, { name }: Page) {
  const word = document.createElement('p')
  word.textContent = name
  sheet.append(word)
  word.animate(
    [
      { opacity: 0, transform: 'translateY(-46px) rotate(-5deg)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 560, easing: DROP },
  )
}

function begin(event: TransitionBeforePreparationEvent) {
  turn = undefined
  const { from, to, sourceElement } = event
  const old = told(document.querySelector('main')) ?? pageAt(from.pathname)
  const next =
    told(sourceElement) ?? met.get(to.pathname) ?? pageAt(to.pathname)
  if (old) met.set(from.pathname, old)
  if (isCalm(event) || !old || !next) return
  if (isDocs(from.pathname) && isDocs(to.pathname)) return

  const back = event.direction === 'back'
  const spot = sourceElement && spotOf(sourceElement)
  const known =
    event.navigationType === 'traverse'
      ? openerAt(back ? placeNow() + 1 : placeNow())
      : undefined
  const opener = (sourceElement && buttonOf(sourceElement)) ?? spot
  const launch = launchSpot()
  const bar = secondBar()
  const top = barTop()
  const sheet = cover(back ? old : next, bar)
  const plugin = travellerTo(back ? from.pathname : to.pathname)
  const pressed = spot ?? (typeof known === 'string' ? undefined : known)
  const logo = plugin
    ? liftLogo(plugin, back ? 'close' : 'open', back ? undefined : pressed)
    : undefined
  turn = {
    sheet,
    way: back ? 'close' : 'open',
    opener: opener ?? known,
    launch,
    logo,
  }

  let covered: Animation
  if (back) {
    bar?.style.setProperty('top', `${top}px`)
    // What is on the page goes first, and its colour is left.
    covered = sheet.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 130,
      fill: 'both',
    })
  } else {
    covered = sheet.animate(
      { clipPath: shapes(spot ?? placeOf(known, innerHeight), screen()) },
      { duration: OPEN, easing: POUR, fill: 'both' },
    )
    if (bar) {
      point(bar, to.pathname)
      bar.animate(
        [{ transform: `translateY(${top}px)` }, { transform: 'none' }],
        { duration: OPEN, easing: SETTLE },
      )
      liftLaunch(bar)
    }
  }

  const slow = setTimeout(() => say(sheet, next), OPEN + SLOW)
  // Somebody went somewhere else before this page was there.
  event.signal.addEventListener('abort', () => {
    clearTimeout(slow)
    sheet.remove()
    logo?.drop()
  })
  const load = event.loader
  event.loader = async () => {
    await Promise.all([load(), covered.finished.catch(() => {})])
    clearTimeout(slow)
  }
}

/** On the new page, before anybody has seen it. */
function finish() {
  place = placeNow()
  paths.set(place, location.pathname)
  if (!turn) return
  const { sheet, way, opener, launch, logo } = turn
  turn = undefined
  document.body.append(sheet)
  sheet.classList.add('page-turn-over')
  // The button of the bar stays until the one of the hero can take over.
  const handOver = launch && landLaunch(launch)
  let gone: Animation
  if (way === 'open') {
    openers.set(place, opener)
    logo?.land()
    gone = sheet.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: CLEAR,
      fill: 'both',
    })
    land()
  } else {
    // It ends as the block of colour a link has under the pointer.
    for (const mark of ['aria-current', 'data-current'])
      for (const name of sheet.querySelectorAll(`.pds-header-name[${mark}]`))
        name.removeAttribute(mark)
    // The card of a plugin may have moved since it was pressed.
    const card = logo?.land(
      typeof opener === 'string' ? undefined : opener,
      CLOSE,
    )
    sheet.animate(
      { clipPath: shapes(placeOf(card ?? opener, -44), screen()).reverse() },
      { duration: CLOSE, easing: POUR, fill: 'both' },
    )
    gone = sheet.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: FADE,
      delay: CLOSE - FADE / 2,
      fill: 'both',
    })
  }
  if (handOver) setTimeout(handOver, CLEAR * 0.8)
  void gone.finished.catch(() => {}).then(() => sheet.remove())
}

/** A link to a part of the same page goes there, it does not jump. */
function glide({ target }: MouseEvent) {
  const link = (target as Element).closest<HTMLAnchorElement>('a[href*="#"]')
  if (!link || link.origin !== location.origin || reducedMotion()) return
  if (link.pathname !== location.pathname) return
  const { style } = document.documentElement
  style.scrollBehavior = 'smooth'
  // It is only read when the scrolling starts.
  setTimeout(() => style.removeProperty('scroll-behavior'), 100)
}

/** The link from a plugin to all of them goes back to where the reader was, when
 * that is where they came from. So does the one from a page under /charts. */
function goBack(event: MouseEvent) {
  const link = (event.target as Element).closest<HTMLAnchorElement>(
    'a[data-back]',
  )
  if (!link || event.button !== 0) return
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const here = placeNow()
  let step = here
  let path = paths.get(step)
  // A step without an address went to a part of the same page.
  while (step > 0 && (!path || isInside(path))) path = paths.get(--step)
  if (step === here || !path || pageAt(path) !== pageAt(link.pathname)) return
  event.preventDefault()
  history.go(step - here)
}

declare global {
  interface Window {
    __plPageTurnArmed?: boolean
  }
}

if (typeof window !== 'undefined' && !window.__plPageTurnArmed) {
  window.__plPageTurnArmed = true
  // Before the router hears of it.
  window.addEventListener(
    'popstate',
    ({ hasUAVisualTransition }) => (shown = hasUAVisualTransition),
    { capture: true },
  )
  place = placeNow()
  paths.set(place, location.pathname)
  document.addEventListener('click', glide, { capture: true })
  document.addEventListener('click', goBack, { capture: true })
  document.addEventListener('astro:before-preparation', begin)
  document.addEventListener('astro:after-swap', finish)
  // A page that had to be loaded the long way, and was then gone back from.
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted)
      for (const sheet of document.querySelectorAll<HTMLElement>('.page-turn'))
        sheet.remove()
  })
}
