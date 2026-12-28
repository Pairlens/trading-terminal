// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a phone shows between a tap on the icon and the terminal.
 *
 * The page used to be empty until all of the code had run: a black screen for
 * two to five seconds, longest in the app on the Home Screen. Now the shell
 * itself carries the outline of the first screen, as plain HTML, and it is
 * there as soon as the stylesheet is. `scripts/fix-spa-shell.ts` draws it into
 * `#pl-boot` at the end of a build, out of `mobile/boot/boot-outline.tsx`.
 *
 * `BOOT_SCRIPT` runs right behind it, before any module: it picks the outline
 * for the address and puts in the words the terminal wrote down the last time
 * (the language, the size of the title, which kinds of market there are). It
 * never says a price, an account or a mood: only what cannot be out of date.
 *
 * `endBoot` takes it away once the real screen stands behind it. The outline
 * uses the same classes in the same places, so nothing moves when it goes;
 * `scripts/e2e/phone-start.smoke.ts` measures that.
 */
import { STORAGE_PREFIX } from '@/lib/storage-prefix'

export const BOOT_ID = 'pl-boot'

const WORDS_KEY = `${STORAGE_PREFIX}boot.words`

/** Everything the outline of Discover and the chart can say. */
export type BootWords = {
  /** The language they are in, so that a stale set is not shown in another. */
  lang: string
  /** By the name of the place they go to, `data-boot-word` in the outline. */
  words: Record<string, string>
  /** Font sizes that depend on how long a word is, in pixels. */
  sizes: { title: number; tile: number }
  /** The kinds of market this terminal has, as they stand in Discover. */
  tiles: Array<string>
  /** The strip that offers to install it was up, and took its room. */
  banner: boolean
}

/**
 * Runs as text, before anything is loaded: it may use nothing from outside
 * itself, and nothing a browser of three years ago does not have.
 */
function drawBoot(id: string, wordsKey: string, languageKey: string): void {
  try {
    const page = document.documentElement
    const boot = document.getElementById(id)
    if (!boot || page.dataset.viewport !== 'mobile') return

    const path = location.pathname
    const market = /^\/([a-z]+)\/[^/]+\/([^/]+)\/?$/.exec(path)
    const chip = market
      ? boot.querySelector<HTMLElement>(`[data-boot-class="${market[1]}"]`)
      : null
    if (path !== '/' && !chip) return

    const read = (key: string): any => {
      const text = localStorage.getItem(key)
      return text ? JSON.parse(text) : null
    }
    const chosen: string = read(languageKey) || navigator.language || 'en'
    const known: BootWords | null = read(wordsKey)
    // The words of the build are English. Anybody else sees none, once.
    const fits = known && (known.lang === chosen || !read(languageKey))
    const words = fits ? known.words : null
    if (words || !/^en\b/i.test(chosen)) {
      for (const place of boot.querySelectorAll<HTMLElement>(
        '[data-boot-word]',
      )) {
        place.textContent =
          (words && words[place.dataset.bootWord as string]) || ''
      }
    }
    if (fits) {
      boot.style.setProperty('--boot-title', `${known.sizes.title}px`)
      boot.style.setProperty('--boot-tile', `${known.sizes.tile}px`)
      const tiles = [...boot.querySelectorAll<HTMLElement>('[data-boot-tile]')]
      const here = tiles.filter((tile) =>
        known.tiles.includes(tile.dataset.bootTile as string),
      )
      for (const tile of tiles) tile.hidden = !here.includes(tile)
      if (here.length % 2 === 1) {
        here[here.length - 1].style.gridColumn = 'span 2'
      }
    }

    if (chip && market) {
      chip.hidden = false
      const [base, quote] = decodeURIComponent(market[2]).split('-')
      const name = chip.lastElementChild
      // An event and a contract address are not names.
      if (name && market[1] !== 'prediction' && base.length < 20) {
        name.textContent = quote ? `${base}-${quote}` : base
      }
    }

    const asApp =
      (navigator as { standalone?: boolean }).standalone === true ||
      matchMedia('(display-mode: standalone)').matches
    // On a first visit it is there wherever there is a Home Screen.
    const banner = known
      ? known.banner
      : /iPhone|iPod|iPad|Android/.test(navigator.userAgent)
    if (!asApp && banner) {
      for (const screen of boot.children) screen.setAttribute('data-banner', '')
    }

    page.dataset.boot = chip ? 'chart' : 'discover'
  } catch {
    // Without storage, or with a word nobody can read, the page starts empty.
  }
}

export const BOOT_SCRIPT = `(${drawBoot.toString()})(${[
  BOOT_ID,
  WORDS_KEY,
  `${STORAGE_PREFIX}language`,
]
  .map((value) => JSON.stringify(value))
  .join(',')})`

/** For the next start. Only written when something in it changed. */
export function rememberBootWords(words: BootWords): void {
  try {
    const text = JSON.stringify(words)
    if (localStorage.getItem(WORDS_KEY) !== text) {
      localStorage.setItem(WORDS_KEY, text)
    }
  } catch {
    // A start without words is still a start.
  }
}

const FADE_MS = 160

/** The real screen is there. Safe to call from every one of them, any time. */
export function endBoot(): void {
  if (typeof document === 'undefined') return
  const page = document.documentElement
  if (!page.dataset.boot || page.dataset.bootOver !== undefined) return
  page.dataset.bootOver = ''
  window.setTimeout(() => {
    delete page.dataset.boot
    delete page.dataset.bootOver
    document.getElementById(BOOT_ID)?.replaceChildren()
  }, FADE_MS)
}
