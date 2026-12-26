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
 * colour of the page each one opens, and night falls on the GitHub link. That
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
          <a
            ref={startStar}
            data-pds="star"
            className={github.stars === undefined ? undefined : 'pds-night'}
            href={github.href}
          >
            GitHub
            {github.stars !== undefined && (
              <span className="pds-stars">
                <StarIcon />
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
