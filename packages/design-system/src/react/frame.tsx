// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

import { startBehavior } from '../behaviors.ts'
import { button, cx, hue } from '../classes.ts'
import { DownIcon, StarIcon } from './icons.tsx'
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

export interface HeaderLink {
  label: string
  href: string
  current?: boolean
  /** The colour the page behind it opens in. Under the pointer the link takes
   * it. Leave it out for a page on the dark ground, or on another site: those
   * turn cream. */
  hue?: Field
}

/** A page in a panel: its name on its own colour, what is there in one line,
 * and something real from it. */
export interface HeaderPage extends HeaderLink {
  text: string
  picture?: ReactNode
  /** How many of the twelve columns it takes. */
  span?: number
}

/** A name that opens a panel instead of a page. */
export interface HeaderGroup {
  label: string
  pages: ReadonlyArray<HeaderPage>
  /** One row of plain links under the pages. */
  more?: ReadonlyArray<HeaderLink>
}

export interface SiteHeaderProps {
  /** `<Logo open />`. */
  logo: ReactNode
  homeHref?: string
  links: ReadonlyArray<HeaderLink | HeaderGroup>
  /** The star count is read when the site is built. Leave it out when GitHub
   * does not answer: never invent one. */
  github?: { href: string; stars?: number }
  /** The one button on the right. */
  children?: ReactNode
  className?: string
}

/** The top bar. It has no background: put it inside the `Ground` of the first
 * section, and it takes its colour. Further down the page it comes back when
 * somebody scrolls up. A pill follows the pointer from name to name, in the
 * colour of the page each one opens, and night falls on the GitHub link. Over a
 * name with a panel the pill opens into it. That bar is fixed: a section with a
 * stacking context of its own needs a `z-index` above the rest of the page.
 * Below 960px the names become a menu on iris with every page in it, which
 * pours out of its button and back into it. */
export function SiteHeader({
  logo,
  homeHref = '/',
  links,
  github,
  children,
  className,
}: SiteHeaderProps) {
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
          <ul>
            {links.map((link) => (
              <li key={link.label}>
                {'pages' in link ? (
                  <Group {...link} />
                ) : (
                  <Name {...link} className="pds-header-name" />
                )}
              </li>
            ))}
            {github && (
              <li>
                <GitHub {...github} className="pds-header-name" />
              </li>
            )}
          </ul>
        </nav>
        <div className="pds-header-end">
          {children}
          <details ref={startMenu} data-pds="menu" className="pds-menu">
            <summary className={button({ variant: 'second', size: 'small' })}>
              <span className="pds-menu-closed">Menu</span>
              <span className="pds-menu-open">Close</span>
            </summary>
            <nav className="pds-menu-sheet" aria-label="Pages">
              <Menu links={links} github={github} />
            </nav>
          </details>
        </div>
      </div>
    </header>
  )
}

function Name({
  label,
  href,
  current,
  hue: tint,
  className,
}: HeaderLink & { className?: string }) {
  return (
    <a
      className={cx(className, tint && hue(tint)) || undefined}
      href={href}
      aria-current={current ? 'page' : undefined}
    >
      {label}
    </a>
  )
}

function GitHub({
  href,
  stars,
  className,
}: {
  href: string
  stars?: number
  className?: string
}) {
  return (
    <a
      ref={startStar}
      data-pds="star"
      className={cx(className, stars !== undefined && 'pds-night') || undefined}
      href={href}
    >
      GitHub
      {stars !== undefined && (
        <span className="pds-stars">
          <StarIcon />
          {stars.toLocaleString('en')}
          <span className="pds-hidden"> stars</span>
        </span>
      )}
    </a>
  )
}

/** A name of the bar and the panel it opens. The panel comes right after its
 * name, so that is where the keyboard goes next. */
function Group({ label, pages, more }: HeaderGroup) {
  const id = `pds-drop-${label.toLowerCase().replace(/\W+/g, '-')}`
  const here = [...pages, ...(more ?? [])].some(({ current }) => current)
  return (
    <>
      <button
        type="button"
        className="pds-header-name"
        aria-expanded="false"
        aria-controls={id}
        data-current={here ? '' : undefined}
      >
        {label}
        <DownIcon />
      </button>
      <div id={id} className="pds-drop pds-cream">
        <ul className="pds-drop-pages">
          {pages.map(({ span, picture, text, ...page }) => (
            <li key={page.href} style={{ '--span': span } as CSSProperties}>
              <a
                className={cx(
                  'pds-tile',
                  page.hue ? hue(page.hue) : 'pds-tile-ink',
                )}
                href={page.href}
                aria-current={page.current ? 'page' : undefined}
              >
                <span className="pds-tile-title">{page.label}</span>
                <span className="pds-tile-text">{text}</span>
                {picture != null && (
                  <span className="pds-tile-picture" aria-hidden="true">
                    {picture}
                  </span>
                )}
              </a>
            </li>
          ))}
        </ul>
        {more && (
          <ul className="pds-drop-more">
            {more.map((link) => (
              <li key={link.href}>
                <Name {...link} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

/** Every page by its name, for a screen without room for panels. */
function Menu({ links, github }: Pick<SiteHeaderProps, 'links' | 'github'>) {
  let place = 0
  return (
    <ul>
      {links.map((link) =>
        'pages' in link ? (
          <li key={link.label} className="pds-menu-group">
            <span style={placed(place)}>{link.label}</span>
            <ul>
              {link.pages.map(({ label, href, current, hue: tint }) => (
                <li key={href} style={placed(place++)}>
                  <Name
                    label={label}
                    href={href}
                    current={current}
                    hue={tint}
                  />
                </li>
              ))}
            </ul>
          </li>
        ) : (
          <li key={link.label} style={placed(place++)}>
            <Name {...link} />
          </li>
        ),
      )}
      {github && (
        <li style={placed(place)}>
          <GitHub {...github} />
        </li>
      )}
    </ul>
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
