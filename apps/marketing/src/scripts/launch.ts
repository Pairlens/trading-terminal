// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What Launch in browser does when it is touched. The bars in it follow the
// pointer, and on a press the same bars rise over the page, the colour first and
// then the dark the terminal opens in. The page is left as soon as it is
// covered, so the terminal starts on what is already on the screen. The browser
// is fetching it meanwhile (the speculation rule in SiteLayout.astro). The
// styles are in styles/launch.css.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import logoOnDark from '@pairlens/design-system/logo/logo-on-dark.svg?url'

/** How long a bar takes to the top, how much later the furthest one starts, and
 * how far the dark is behind the colour. */
const RISE = 380
const SPREAD = 110
const BEHIND = 100
/** By now the last of the colour is leaving over the top. */
const COVERED = 520
/** After this the wait needs words, and after this it is not going to happen. */
const SLOW = 1800
const LOST = 12000

const GROUND = '#0a0806'

const launchOf = (event: Event) =>
  event.target instanceof Element
    ? event.target.closest<HTMLAnchorElement>('a[data-launch-terminal]')
    : null

/** A press that opens another tab, or nothing, leaves the page where it is. */
export function staysHere(
  event: Pick<
    MouseEvent,
    'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'
  >,
): boolean {
  return (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
}

/** One bar is about as wide as a thumb, on every screen. */
export const barsFor = (width: number) =>
  Math.min(16, Math.max(6, Math.round(width / 95)))

function follow(event: PointerEvent) {
  const link = launchOf(event)
  if (!link) return
  const { left, width } = link.getBoundingClientRect()
  link.style.setProperty('--x', ((event.clientX - left) / width).toFixed(3))
}

let lower: ((atOnce?: boolean) => void) | undefined

function raise(link: HTMLAnchorElement, from: number) {
  const curtain = document.createElement('div')
  curtain.className = 'launch-curtain'
  const count = barsFor(innerWidth)
  const rises: Array<Animation> = []
  for (let at = 0; at < count; at++) {
    const bar = document.createElement('i')
    const layers = [document.createElement('b'), document.createElement('b')]
    bar.append(...layers)
    curtain.append(bar)
    const far = Math.abs((at + 0.5) / count - from)
    layers.forEach((layer, n) =>
      rises.push(
        layer.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], {
          duration: RISE,
          delay: far * SPREAD + n * BEHIND,
          // `--ease-pour`
          easing: 'cubic-bezier(0.3, 0.6, 0.2, 1)',
          fill: 'both',
        }),
      ),
    )
  }
  const middle = document.createElement('div')
  const logo = new Image(1279, 149)
  logo.src = logoOnDark
  logo.alt = ''
  const words = document.createElement('p')
  words.setAttribute('role', 'status')
  middle.append(logo, words)
  curtain.append(middle)
  document.body.append(curtain)
  rises.push(
    logo.animate(
      [
        { opacity: 0, transform: 'translateY(40px) scale(0.8)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 360,
        delay: COVERED - 260,
        // `--ease-drop`
        easing: 'cubic-bezier(0.2, 1.3, 0.4, 1)',
        fill: 'both',
      },
    ),
  )

  link.dataset.launching = ''
  const colour = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  )
  const before = colour?.content
  if (colour) colour.content = GROUND

  const timers = [
    setTimeout(() => location.assign(link.href), COVERED),
    setTimeout(() => (words.textContent = 'Opening the terminal'), SLOW),
    setTimeout(() => lower?.(), LOST),
  ]
  const key = ({ key: name }: KeyboardEvent) => {
    if (name === 'Escape') lower?.()
  }
  document.addEventListener('keydown', key)

  lower = (atOnce = false) => {
    lower = undefined
    timers.forEach(clearTimeout)
    document.removeEventListener('keydown', key)
    delete link.dataset.launching
    if (colour && before !== undefined) colour.content = before
    if (atOnce) return curtain.remove()
    for (const rise of rises) {
      rise.playbackRate = -1.4
      rise.play()
    }
    void Promise.allSettled(rises.map(({ finished }) => finished)).then(() =>
      curtain.remove(),
    )
  }
}

function press(event: MouseEvent) {
  const link = launchOf(event)
  if (!link || lower || event.defaultPrevented) return
  if (staysHere(event) || reducedMotion()) return
  event.preventDefault()
  // With the keyboard there is no pointer, and it starts from the middle.
  const { left, width } = link.getBoundingClientRect()
  const x = event.detail === 0 ? left + width / 2 : event.clientX
  raise(link, x / innerWidth)
}

declare global {
  interface Window {
    __plLaunchArmed?: boolean
  }
}

if (typeof window !== 'undefined' && !window.__plLaunchArmed) {
  window.__plLaunchArmed = true
  // On the document, so it is there on every page after a client-side
  // navigation.
  document.addEventListener('pointerover', follow, { passive: true })
  document.addEventListener('pointermove', follow, { passive: true })
  document.addEventListener('pointerdown', follow, { passive: true })
  document.addEventListener('click', press)
  // Safari shows `:active` on a touch only when somebody listens.
  document.addEventListener('touchstart', () => {}, { passive: true })
  // Back from the terminal: the browser may bring the page as it was left.
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted) lower?.(true)
  })
}
