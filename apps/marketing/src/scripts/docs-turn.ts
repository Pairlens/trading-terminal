// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// From one article of the docs to another. Only the article changes: the list of
// pages keeps its place and its open sections, the solid block travels from the
// name of the old page to the new one, and the article leaves and arrives in
// the same direction. Every other page of the site: page-turn.ts.
import { isCalm } from './page-turn'
import type { TransitionBeforePreparationEvent } from 'astro:transitions/client'
import { isDocs } from '@/lib/pages'

const LEAVE = 130
const TRAVEL = 420
const SETTLE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const ARRIVE = 'cubic-bezier(0.16, 1, 0.3, 1)'

/** What stays, and goes to its new place if that is somewhere else. */
const STAYS = ['.docs-side', '.docs-dock']
/** What is new on every page. */
const CHANGES = '.docs-main, .docs-aside'

const all = <T extends HTMLElement>(selector: string) =>
  Array.from(document.querySelectorAll<T>(selector))
const names = () => all<HTMLAnchorElement>('.docs-pages a')
const groups = () => all<HTMLDetailsElement>('.docs-group')
const listOf = () => document.getElementById('docs-pages')
const topOf = (selector: string) =>
  document.querySelector(selector)?.getBoundingClientRect().top

/** `--time-open`, and a bit. */
export const OPENING = 600
/** The height of five names in the list. */
export const SOME = 226

/** Something that is about to open or close moves as if it ended where the
 * screen does. The longest section has 38 names, and with all of them the part
 * that can be seen would be over at once. */
export function keepInSight(names: HTMLElement | null) {
  if (!names) return
  const room = innerHeight - names.getBoundingClientRect().top
  names.style.maxHeight = `${Math.max(room, SOME)}px`
  setTimeout(() => names.style.removeProperty('max-height'), OPENING)
}

interface Before {
  calm: boolean
  traverse: boolean
  /** Where the page was, and whether its top bar was in sight. */
  y: number
  bar: boolean
  tops: Array<number | undefined>
  /** The list: how far it was scrolled, what was open, and the current page. */
  scroll: number
  open: Array<boolean>
  current: number
  /** 1 when the new page is further down the list. */
  way: 1 | -1
  phone: boolean
}
let before: Before | undefined

function leave(event: TransitionBeforePreparationEvent) {
  before = undefined
  const { from, to } = event
  if (!isDocs(from.pathname) || !isDocs(to.pathname)) return
  const links = names()
  const current = links.findIndex((link) => link.hasAttribute('aria-current'))
  const next = links.findIndex(
    ({ pathname }) => pathname === to.pathname.replace(/\/$/, ''),
  )
  const calm = isCalm(event)
  const way = next < current ? -1 : 1
  const side = document.querySelector('.docs-side')
  const phone = side !== null && getComputedStyle(side).position === 'static'
  before = {
    calm,
    traverse: event.navigationType === 'traverse',
    y: scrollY,
    bar: (topOf('.pds-header-bar') ?? -72) > -72,
    tops: STAYS.map(topOf),
    scroll: listOf()?.scrollTop ?? 0,
    open: groups().map(({ open }) => open),
    current,
    way,
    phone,
  }
  if (calm) return
  // On a phone the list is closed again on every page.
  const gone = all(phone ? `${CHANGES}, .docs-pages` : CHANGES).map((part) =>
    part.animate(
      [{}, { opacity: 0, transform: `translateY(${-14 * way}px)` }],
      { duration: LEAVE, easing: 'ease-in', fill: 'forwards' },
    ),
  )
  const load = event.loader
  event.loader = async () => {
    await Promise.all([load(), ...gone.map(({ finished }) => finished)])
  }
  event.signal.addEventListener('abort', () => {
    for (const animation of gone) animation.cancel()
  })
}

/** The solid block goes from the name of the old page to the new one. The side
 * that leads is faster, so it stretches on its way. */
function travel(old: HTMLElement | undefined, to: HTMLElement) {
  const from = old?.getBoundingClientRect()
  if (!old || !from?.height) return
  const here = to.getBoundingClientRect()
  const [top, bottom] = [from.top - here.top, here.bottom - from.bottom]
  const pseudoElement = '::before'
  const [fast, slow] = [
    { duration: TRAVEL * 0.7, easing: SETTLE, pseudoElement },
    { duration: TRAVEL, easing: SETTLE, pseudoElement },
  ]
  to.animate({ top: [`${top}px`, '0px'] }, top > 0 ? fast : slow)
  to.animate({ bottom: [`${bottom}px`, '0px'] }, top > 0 ? slow : fast)
  // The letters turn light when the block is under them.
  to.animate([{ color: getComputedStyle(old).color }, {}], TRAVEL * 0.35)
}

function arrive() {
  if (!before) return
  const { calm, traverse, y, bar, tops, scroll, open, current, way, phone } =
    before
  before = undefined

  // The list, as it was.
  const [list, links, sections] = [listOf(), names(), groups()]
  const now = links.find((link) => link.hasAttribute('aria-current'))
  const mine = now?.closest('details')
  const opens = mine && !open[sections.indexOf(mine)] && !phone
  list?.setAttribute('data-still', '')
  sections.forEach((section, index) => {
    section.open = (section === mine && !opens) || open[index]
  })
  if (list) list.scrollTop = scroll
  void list?.offsetHeight
  list?.removeAttribute('data-still')

  // Further down an article, the next one starts where the text starts, and
  // everything around it can stay.
  const docs = document.querySelector<HTMLElement>('.docs')
  const dock = document.querySelector<HTMLElement>('.docs-dock-row')
  if (!traverse && !location.hash && !bar && !phone && docs && dock) {
    const start = docs.getBoundingClientRect().top + scrollY - dock.offsetHeight
    scrollTo({ top: Math.min(y, start), behavior: 'instant' })
  }

  if (opens)
    requestAnimationFrame(() => {
      keepInSight(mine.querySelector('ul'))
      mine.open = true
    })
  if (calm) return

  STAYS.forEach((selector, index) => {
    const moved = (tops[index] ?? 0) - (topOf(selector) ?? 0)
    if (phone || Math.abs(moved) < 1) return
    document
      .querySelector(selector)
      ?.animate(
        [{ transform: `translateY(${moved}px)` }, { transform: 'none' }],
        { duration: TRAVEL, easing: SETTLE },
      )
  })
  if (now && !opens) travel(links[current], now)
  for (const part of all(CHANGES))
    part.animate(
      [
        { opacity: 0, transform: `translateY(${30 * way}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: TRAVEL, easing: ARRIVE },
    )
}

document.addEventListener('astro:before-preparation', leave)
document.addEventListener('astro:after-swap', arrive)
