// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Launch in browser. The most important button of the site, and the only one
// that does more than go down when it is pressed: volume bars in the colours of
// the asset classes rise in it and follow the pointer, and on a press they rise
// over the whole page until it is the terminal (scripts/launch.ts,
// styles/launch.css).
import { Button, Door } from '@pairlens/design-system'
import type { ButtonProps } from '@pairlens/design-system'
import type { CSSProperties } from 'react'
import { SITE } from '@/lib/site'

const LABEL = 'Launch in browser'

/** The bars, for a link with `data-launch-terminal`. They lie under its words. */
export function LaunchBars({ count = 14 }: { count?: number }) {
  return (
    <span className="launch-bars" aria-hidden="true">
      {Array.from({ length: count }, (_, at) => (
        <i
          key={at}
          style={{ '--at': ((at + 0.5) / count).toFixed(3) } as CSSProperties}
        />
      ))}
    </span>
  )
}

/** `surface` is where it is, for the analytics. With `at` it opens on one page
 * of the terminal, and then its words say which. */
export function LaunchButton({
  surface,
  at = '',
  children = LABEL,
  ...look
}: { surface: string; at?: string } & Pick<
  ButtonProps,
  'size' | 'className' | 'children'
>) {
  return (
    <Button
      href={`${SITE.launchUrl}${at}`}
      data-launch-terminal={surface}
      {...look}
    >
      <LaunchBars />
      {children}
    </Button>
  )
}

/** The big green one at the end of a page. `main` is off on a page about
 * something only the desktop app has, where the other door is the big one. */
export function LaunchDoor({
  surface,
  main = true,
}: {
  surface: string
  main?: boolean
}) {
  return (
    <Door
      main={main}
      href={SITE.launchUrl}
      data-launch-terminal={surface}
      title={
        <>
          <LaunchBars count={24} />
          {LABEL}
        </>
      }
    >
      <span className="site-launch-note">
        Explore live charts for free. No sign-up needed.
      </span>
    </Door>
  )
}
