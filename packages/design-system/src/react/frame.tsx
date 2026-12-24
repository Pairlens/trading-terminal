// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

import { startBehavior } from '../behaviors.ts'
import { button, cx, hue } from '../classes.ts'
import { StarIcon } from './icons.tsx'
import type { Field } from '../classes.ts'
import type { CSSProperties, ReactNode } from 'react'

/* Site only: the styles of everything in this file ship in site.css. */

const startBar = (element: HTMLElement | null) =>
  element ? startBehavior('bar', element) : undefined
const startLinks = (element: HTMLElement | null) =>
  element ? startBehavior('links', element) : undefined
const startMenu = (element: HTMLElement | null) =>
  element ? startBehavior('menu', element) : undefined
const startStar = (element: HTMLElement | null) =>
  element ? startBehavior('star', element) : undefined

/** The names of the menu fall in one after the other, in this order. */
const placed = (place: number) => ({ '--place': place }) as CSSProperties

/** Where the little stars come to lie on the edge of the block, counted in stars
 * from the big one, and how far each one is turned. */
const LITTLE_STARS = [
  { x: -3.7, y: -1.3, size: 0.9, turn: -160 },
  { x: -1.6, y: 1.4, size: 0.7, turn: -132 },
  { x: 0.95, y: -1.45, size: 0.72, turn: 162 },
  { x: 2.8, y: -0.7, size: 0.98, turn: 130 },
  { x: 2, y: 1.4, size: 0.62, turn: 90 },
]

/** An empty star, the way GitHub shows one that nobody has given yet. Under the
 * pointer a gold one falls into it. It is only a hint: when the pointer leaves,
 * the place is empty again. */
function StarToGive() {
  return (
    <span className="pds-star">
      <StarIcon />
      <StarIcon className="pds-star-gold" />
      {LITTLE_STARS.map(({ x, y, size, turn }, place) => (
        <span
          key={place}
          className="pds-star-little"
          style={
            {
              '--x': x,
              '--y': y,
              '--size': size,
              '--turn': `${turn}deg`,
              '--place': place,
            } as CSSProperties
          }
        >
          <StarIcon />
        </span>
      ))}
    </span>
  )
}

export interface SiteHeaderProps {
  /** `<Logo open />`. */
  logo: ReactNode
  homeHref?: string
  links: ReadonlyArray<{
    label: string
    href: string
    current?: boolean
    /** The colour the page behind it opens in. Under the pointer the link takes
     * it. Leave it out for a page on the dark ground, or on another site: those
     * turn cream. */
    hue?: Field
  }>
  /** The star count is read when the site is built. Leave it out when GitHub
   * does not answer: never invent one. */
  github?: { href: string; stars?: number }
  /** The one button on the right. */
  children?: ReactNode
  className?: string
}

/** The top bar. It has no background: put it inside the `Ground` of the first
 * section, and it takes its colour. Further down the page it comes back when
 * somebody scrolls up. A pill follows the pointer from link to link, in the
 * colour of the page each one opens, and a star falls into the GitHub link. That
 * bar is fixed: a section with a stacking context of its own needs a `z-index`
 * above the rest of the page. Below 1100px the links become a menu with the page
 * names on iris, which pours out of its button and back into it. */
export function SiteHeader({
  logo,
  homeHref = '/',
  links,
  github,
  children,
  className,
}: SiteHeaderProps) {
  const items = (
    <ul>
      {links.map(({ label, href, current, hue: tint }, place) => (
        <li key={href} style={placed(place)}>
          <a
            className={tint && hue(tint)}
            href={href}
            aria-current={current ? 'page' : undefined}
          >
            {label}
          </a>
        </li>
      ))}
      {github && (
        <li style={placed(links.length)}>
          <a ref={startStar} data-pds="star" href={github.href}>
            GitHub
            {github.stars !== undefined && (
              <span className="pds-stars">
                <StarToGive />
                {github.stars.toLocaleString('en')}
                <span className="pds-hidden"> stars</span>
              </span>
            )}
          </a>
        </li>
      )}
    </ul>
  )
  return (
    <header
      ref={startBar}
      data-pds="bar"
      className={cx('pds-header', className)}
    >
      <div className="pds-header-bar">
        <a
          className="pds-header-logo"
          href={homeHref}
          aria-label="Pairlens home"
        >
          {logo}
        </a>
        <nav
          ref={startLinks}
          data-pds="links"
          className="pds-header-links"
          aria-label="Primary"
        >
          {items}
        </nav>
        <div className="pds-header-end">
          {children}
          <details ref={startMenu} data-pds="menu" className="pds-menu">
            <summary className={button({ variant: 'second', size: 'small' })}>
              <span className="pds-menu-closed">Menu</span>
              <span className="pds-menu-open">Close</span>
            </summary>
            <nav className="pds-menu-sheet" aria-label="Pages">
              {items}
            </nav>
          </details>
        </div>
      </div>
    </header>
  )
}

export interface LegalFooterProps {
  /** `LEGAL_DISCLAIMER` in apps/marketing/src/lib/site.ts, word for word. This
   * package holds no copy of it on purpose. */
  heading: string
  body: ReadonlyArray<string>
  /** `FOOTER_LEGAL_LINKS`: Privacy, Terms and Licensing. */
  links: ReadonlyArray<{ label: string; href: string }>
  className?: string
}

/** The risk disclosure and the legal links, at the end of every page, with no
 * exception. */
export function LegalFooter({
  heading,
  body,
  links,
  className,
}: LegalFooterProps) {
  return (
    <footer className={cx('pds-legal', className)}>
      <h2>{heading}</h2>
      {body.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      <nav aria-label="Legal">
        <ul>
          {links.map(({ label, href }) => (
            <li key={href}>
              <a href={href}>{label}</a>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  )
}
