// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The 18 themes on a photo of the real terminal. It changes on its own while
// somebody looks at it, until they pick one.
import { ArrowOutIcon, Button } from '@pairlens/design-system'
import { useEffect, useRef, useState } from 'react'
import { FAMILIES, linkTo } from './catalog'
import { THEMES, TOUR, themePhoto } from './themes'
import type { CSSProperties } from 'react'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

interface Shot {
  id: string
  light: boolean
}
const FIRST: Shot = { id: TOUR[0], light: false }

/** The tour goes round twice, and the second time each theme shows the mode it
 * did not show the first time. */
function onTour(turn: number): Shot {
  const at = turn % TOUR.length
  const second = turn % (TOUR.length * 2) >= TOUR.length
  return { id: TOUR[at], light: (at % 2 === 1) !== second }
}

export default function ThemeShow() {
  const screen = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(screen)
  const [playing, setPlaying] = useAutoplay()
  const [picked, setPicked] = useState(FIRST)
  const [photo, setPhoto] = useState({ now: FIRST, before: FIRST, turn: 0 })
  const turn = useRef(0)

  // The photo changes once it has arrived, so a slow line never shows a gap.
  useEffect(() => {
    let late = false
    const image = new Image()
    image.onload = () => {
      if (late) return
      setPhoto((was) =>
        was.now === picked
          ? was
          : { now: picked, before: was.now, turn: was.turn + 1 },
      )
    }
    image.src = themePhoto(picked.id, picked.light)
    return () => {
      late = true
    }
  }, [picked])

  useEffect(() => {
    if (!playing || !visible) return
    const next = onTour(turn.current + 1)
    new Image().src = themePhoto(next.id, next.light)
    const timer = setTimeout(
      () => {
        turn.current += 1
        setPicked(next)
      },
      turn.current === 0 ? 900 : 2600,
    )
    return () => clearTimeout(timer)
  }, [playing, visible, picked])

  const pick = (shot: Shot) => {
    setPlaying(false)
    setPicked(shot)
    track('theme_previewed', {
      theme: shot.id,
      mode: shot.light ? 'light' : 'dark',
    })
  }

  const shown = THEMES.find(({ id }) => id === photo.now.id) ?? THEMES[0]
  const plugin = FAMILIES.themes.plugins.find(({ id }) => id === shown.id)!
  return (
    <section
      className="pds-field plug-card plug-themes"
      aria-labelledby="themes"
      style={{ background: shown.main }}
    >
      <div className="plug-themes-head">
        <div>
          <h3 id="themes" className="plug-big">
            {THEMES.length} themes
          </h3>
          <p>
            Every one comes in dark and light. This is the real terminal, with{' '}
            <span className="plug-whole">BTC-USDT</span> on OKX, 24 December
            2026.
          </p>
        </div>
        <div className="plug-themes-mode">
          <PauseToggle
            playing={playing}
            onChange={setPlaying}
            thing="the themes"
          />
          {[false, true].map((light) => (
            <Button
              key={String(light)}
              variant={picked.light === light ? undefined : 'second'}
              aria-pressed={picked.light === light}
              onClick={() => pick({ id: picked.id, light })}
            >
              {light ? 'Light' : 'Dark'}
            </Button>
          ))}
        </div>
      </div>
      <div className="plug-swatches" role="group" aria-label="Themes">
        {THEMES.map((theme) => {
          const colors = picked.light ? theme.light : theme.dark
          return (
            <button
              key={theme.id}
              type="button"
              aria-pressed={theme.id === picked.id}
              onClick={() => pick({ id: theme.id, light: picked.light })}
              style={
                {
                  background: colors.ground,
                  color: colors.text,
                  '--rises': colors.up,
                  '--falls': colors.down,
                } as CSSProperties
              }
            >
              <svg
                aria-hidden="true"
                width="26"
                height="26"
                viewBox="0 0 26 26"
              >
                <path
                  fill="var(--falls)"
                  d="M3.2 9h1.6v3H7v8H4.8v3H3.2v-3H1v-8h2.2z"
                />
                <path
                  fill="var(--rises)"
                  d="M12.2 5h1.6v3H16v10h-2.2v3h-1.6v-3H10V8h2.2zM21.2 1h1.6v3H25v9h-2.2v4h-1.6v-4H19V4h2.2z"
                />
              </svg>
              {theme.name}
            </button>
          )
        })}
      </div>
      <div ref={screen} className="plug-photo">
        <div
          role="img"
          aria-label={`The Pairlens terminal in the ${shown.name} theme, ${photo.now.light ? 'light' : 'dark'}`}
        >
          <img
            src={themePhoto(photo.before.id, photo.before.light)}
            alt=""
            width={2400}
            height={1235}
            loading="lazy"
          />
          {photo.turn > 0 && (
            <img
              key={photo.turn}
              className="plug-photo-next"
              src={themePhoto(photo.now.id, photo.now.light)}
              alt=""
              width={2400}
              height={1235}
            />
          )}
        </div>
        <a {...linkTo(plugin)}>
          More about {shown.name}
          <ArrowOutIcon size={18} />
        </a>
      </div>
    </section>
  )
}
