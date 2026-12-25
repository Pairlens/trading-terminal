// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The logo of a plugin comes along to its page. It is picked up where it was
// pressed, waits on the colour of the page that opens (page-turn.ts), and flies
// to its place next to the name. On the way back it flies home into its card.
// Every logo that can travel carries `data-travels`, the last part of the
// address of its page.
import type { Spot } from './page-turn'

const LIFT = 420
const FLY = 560
const FADE = 160
const ARRIVE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const RISE = 'cubic-bezier(0.3, 0.1, 0.3, 1)'
/** The size it is drawn at on the way. It is scaled from there. */
const DRAWN = 192

interface Pose {
  /** Its middle, on the screen. */
  x: number
  y: number
  size: number
  /** In radians. */
  angle: number
}

const middleOf = ({ left, top, right, bottom }: Spot) => ({
  x: (left + right) / 2,
  y: (top + bottom) / 2,
})

function poseOf(logo: HTMLElement): Pose {
  const { a, b } = new DOMMatrix(getComputedStyle(logo).transform)
  return {
    ...middleOf(logo.getBoundingClientRect()),
    size: logo.offsetWidth,
    angle: Math.atan2(b, a),
  }
}

const css = ({ x, y, size, angle }: Pose) =>
  `translate(${x - DRAWN / 2}px, ${y - DRAWN / 2}px) rotate(${angle}rad) scale(${size / DRAWN})`

/** Which logo goes to a page: /plugins/kraken is "kraken". */
export const travellerTo = (path: string): string | undefined =>
  /^\/plugins\/(?:[^/]+\/)*([^/]+)\/?$/.exec(path)?.[1]

/** The logo that can be seen, and of two the one closest to a spot. */
function find(name: string, near?: Spot): HTMLImageElement | undefined {
  const aim = near && middleOf(near)
  const away = (logo: Element) => {
    const { x, y } = middleOf(logo.getBoundingClientRect())
    return aim ? Math.hypot(x - aim.x, y - aim.y) : 0
  }
  return Array.from(
    document.querySelectorAll<HTMLImageElement>(
      `[data-travels="${CSS.escape(name)}"]`,
    ),
  )
    .filter((logo) => {
      const { top, bottom, width } = logo.getBoundingClientRect()
      return (
        width > 0 &&
        bottom > 0 &&
        top < innerHeight &&
        getComputedStyle(logo).visibility === 'visible'
      )
    })
    .sort((a, b) => away(a) - away(b))[0]
}

/** Where it goes when its new place is not there to be measured. In a plugin that
 * somebody searched for it stands at the start, 20px from three sides. */
function placeIn(home: Spot, found: boolean): Pose {
  const height = home.bottom - home.top
  const pose = { ...middleOf(home), angle: 0 }
  if (found)
    return { ...pose, x: home.left + 2 + height / 2, size: height - 40 }
  return { ...pose, size: Math.min(home.right - home.left, height) }
}

export interface Flight {
  /** Lands on the new page. Gives back where its link is, when it found it. */
  land: (home?: Spot, duration?: number) => Spot | undefined
  /** Nobody goes anywhere after all. */
  drop: () => void
}

/** Every name stands in the top left, so the logo already leaves for there. */
const ahead = ({ x, y, size, angle }: Pose): Pose => ({
  x: x + (innerWidth * 0.08 - x) * 0.3,
  y: y + (innerHeight * 0.28 - y) * 0.3,
  size: size * 0.8 + 38,
  angle: angle - 0.09,
})

/** Picks the logo up. Nothing, when it is not on the screen. */
export function liftLogo(
  name: string,
  way: 'open' | 'close',
  near?: Spot,
): Flight | undefined {
  const logo = find(name, near)
  if (!logo) return
  const ghost = document.createElement('img')
  ghost.src = logo.currentSrc || logo.src
  ghost.alt = ''
  ghost.className = 'page-turn-logo'
  ghost.width = ghost.height = DRAWN
  document.body.append(ghost)
  logo.style.visibility = 'hidden'

  const start = poseOf(logo)
  const held = way === 'open' ? ahead(start) : start
  ghost.animate([{ transform: css(start) }, { transform: css(held) }], {
    duration: LIFT,
    easing: RISE,
    fill: 'both',
  })

  return {
    land(home, duration = FLY) {
      document.body.append(ghost)
      // The plugins that somebody searched for come a moment later, in the
      // place of all of them (PluginFinder.tsx).
      const { searched } = (history.state ?? {}) as { searched?: string }
      const place = searched ? undefined : find(name, home)
      const end = place ? poseOf(place) : home && placeIn(home, !!searched)
      place?.style.setProperty('visibility', 'hidden')
      const flown = ghost.animate(
        [{ transform: css(held) }, { transform: css(end ?? held) }],
        { duration, easing: ARRIVE, fill: 'both' },
      )
      // Without a logo to become, it goes out.
      if (!place)
        ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: FADE,
          delay: Math.max(0, duration - FADE),
          fill: 'both',
        })
      void flown.finished
        .catch(() => {})
        .then(() => {
          place?.style.removeProperty('visibility')
          ghost.remove()
        })
      return place?.closest('a')?.getBoundingClientRect()
    },
    drop() {
      logo.style.removeProperty('visibility')
      ghost.remove()
    },
  }
}
