// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "What comes in the box?": the first screen of /plugins. The box waits until it
// can be seen and is then tipped out (pile.ts). For a reader who asked for less
// movement the logos stand in rows, and there is nothing to shake.
import { Answer, Button } from '@pairlens/design-system'
import { onScreen, reducedMotion } from '@pairlens/design-system/behaviors'
import { cx, hue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { PLUGINS, TOTAL, linkTo, slugOf } from './catalog'
import type { ReactNode } from 'react'
import type { Pile } from './pile'
import { LaunchButton } from '@/components/LaunchButton'

/** Mixed, so one kind of logo does not land in one corner. */
const MIXED = PLUGINS.map((plugin, n) => ({ plugin, key: (n * 47) % TOTAL }))
  .sort((a, b) => a.key - b.key)
  .map(({ plugin }) => plugin)

/** The names of all of them are links further down, and these are to play with,
 * so they are images and not links. */
async function openPage(logo: HTMLImageElement) {
  const { navigate } = await import('astro:transitions/client')
  await navigate(logo.dataset.href!, { sourceElement: logo })
}

/** `children` is the site's top bar, which sits in the same colour. */
export default function TheBox({ children }: { children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const tag = useRef<HTMLElement>(null)
  const pile = useRef<Pile | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const element = box.current
    const name = tag.current
    if (!element || !name || reducedMotion()) return
    const logos = [...element.querySelectorAll('img')]
    let gone = false
    let width = 0
    let again = 0

    const tip = async () => {
      const { default: Matter } = await import('matter-js')
      const { tipOut } = await import('./pile')
      if (gone) return
      pile.current?.stop()
      width = element.clientWidth
      pile.current = tipOut(Matter, element, name, logos, (n) => {
        void openPage(logos[n])
      })
      setOpen(true)
    }
    const unwatch = onScreen(element, (visible) => {
      if (!visible) return
      unwatch()
      void tip()
    })
    const resized = new ResizeObserver(() => {
      if (!width || Math.abs(element.clientWidth - width) <= 6) return
      clearTimeout(again)
      again = window.setTimeout(() => void tip(), 250)
    })
    resized.observe(element)

    return () => {
      gone = true
      unwatch()
      resized.disconnect()
      clearTimeout(again)
      pile.current?.stop()
    }
  }, [])

  return (
    <div className={cx('pds-field plug-top', hue('magenta'))}>
      {children}
      <section className="plug-hero" aria-labelledby="box">
        <Answer id="box" as="h1" question="What comes in the box?" largest>
          {TOTAL} plugins.
        </Answer>
        <div className="plug-hero-foot">
          <p>
            Connect Kraken for crypto, Alpaca for US stocks or Claude for chart
            analysis. All {TOTAL} plugins come free with Pairlens. Switch on the
            ones you use and hide the rest.
          </p>
          <div className="pds-row">
            <LaunchButton surface="plugins-hero" />
            {open && (
              <Button variant="second" onClick={() => pile.current?.shake()}>
                Shake the box
              </Button>
            )}
          </div>
        </div>
      </section>
      <div className="plug-room" />
      <div
        ref={box}
        className="plug-pile"
        data-open={open ? '' : undefined}
        aria-hidden="true"
      >
        {MIXED.map((plugin) => {
          const { href, ...page } = linkTo(plugin)
          return (
            <img
              key={plugin.id}
              src={plugin.logo}
              alt=""
              width={72}
              height={72}
              draggable={false}
              data-name={plugin.name}
              data-href={href}
              data-travels={slugOf(plugin.id)}
              {...page}
              onClick={({ currentTarget }) => {
                // The pile tells a press from a throw itself.
                if (!pile.current) void openPage(currentTarget)
              }}
            />
          )
        })}
        <b ref={tag} />
      </div>
    </div>
  )
}
