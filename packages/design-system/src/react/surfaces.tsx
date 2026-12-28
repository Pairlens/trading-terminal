// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { startBehavior } from '../behaviors.ts'
import { cx, hue as hueClass, tileHue } from '../classes.ts'
import { vars } from './style.ts'
import type { ComponentProps, ReactNode } from 'react'

import type { Hue, TileHue } from '../classes.ts'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { HeadingLevel } from './text.tsx'

/** A 12-column grid of tiles. Mix widths (7 and 5, or 4, 4 and 4) and never set
 * a row of equal squares. */
export function Wall({ className, ...rest }: ComponentProps<'div'>) {
  return <div className={cx('pds-wall', className)} {...rest} />
}

export interface TileProps {
  /** Three to six words. It is sized by the tile, so it stays big in a narrow
   * one. */
  title: ReactNode
  /** Never the colour of the section: on gold, the gold one is `cream`. */
  hue?: TileHue
  /** One line, two rows at most. */
  text?: ReactNode
  /** Columns out of twelve. */
  span?: number
  /** A real clip or screenshot, bleeding off the bottom right corner. */
  picture?: ReactNode
  /** Short facts at the bottom of a tile with no picture. */
  tags?: ReadonlyArray<string>
  /** A `TileCorner`: the grip that moves it, the button that expands it. */
  corner?: ReactNode
  as?: HeadingLevel
  /** With one of these the whole tile can be pressed. */
  href?: string
  onClick?: () => void
  className?: string
}

/** A coloured card with a big heading and a real picture. In the terminal it is
 * the starter in an empty section. */
export function Tile({
  title,
  hue = 'iris',
  text,
  span,
  picture,
  tags,
  corner,
  as: Heading = 'h3',
  href,
  onClick,
  className,
}: TileProps) {
  // A heading may not sit inside a button, and a link around one reads the
  // whole card out as a heading.
  const pressed = href !== undefined || onClick !== undefined
  const Title = pressed ? 'span' : Heading
  const Text = pressed ? 'span' : 'p'
  const shared = {
    className: cx('pds-tile', tileHue(hue), className),
    style: span ? vars({ '--span': span }) : undefined,
  }
  const content = (
    <>
      <Title className="pds-tile-title">{title}</Title>
      {text != null && <Text className="pds-tile-text">{text}</Text>}
      {picture != null && <span className="pds-tile-picture">{picture}</span>}
      {tags && tags.length > 0 && (
        <span className="pds-tile-tags">
          {tags.map((tag) => (
            <span key={tag} className="pds-tag">
              {tag}
            </span>
          ))}
        </span>
      )}
    </>
  )
  if (href !== undefined) {
    return (
      <a href={href} {...shared}>
        {content}
      </a>
    )
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} {...shared}>
        {content}
      </button>
    )
  }
  return (
    <article {...shared}>
      {content}
      {corner}
    </article>
  )
}

export interface TileCornerProps extends ComponentProps<'button'> {
  /** What will happen: "Move this tile". */
  label: string
}

/** The one control a tile may hold, in its top right corner. */
export function TileCorner({ label, className, ...rest }: TileCornerProps) {
  return (
    <button
      type="button"
      className={cx('pds-tile-corner', className)}
      aria-label={label}
      {...rest}
    />
  )
}

export interface CalloutProps extends Omit<ComponentProps<'aside'>, 'title'> {
  title?: ReactNode
  hue?: Hue
}

/** One thing worth stopping for in a long text. Never a warning about money:
 * that goes in the text, in plain words, with no colour. */
export function Callout({
  title,
  hue = 'green',
  className,
  children,
  ...rest
}: CalloutProps) {
  return (
    <aside className={cx('pds-callout', hueClass(hue), className)} {...rest}>
      {title != null && <p className="pds-callout-title">{title}</p>}
      {typeof children === 'string' ? <p>{children}</p> : children}
    </aside>
  )
}

const startCopy = (element: HTMLElement | null) =>
  element ? startBehavior('copy', element) : undefined

export interface CodeBlockProps extends Omit<
  ComponentProps<'figure'>,
  'onCopy'
> {
  /** What lands on the clipboard, when it differs from what is on screen: no
   * shell prompt, no comment. */
  copyText?: string
  /** Both words of the button. `false` leaves it out. */
  copyLabels?: { copy: string; copied: string } | false
}

/** Code and commands on ink. The install command comes before anything to
 * paste. Tint words with the `code` classes. */
export function CodeBlock({
  copyText,
  copyLabels = { copy: 'Copy', copied: 'Copied' },
  className,
  children,
  ...rest
}: CodeBlockProps) {
  return (
    <figure
      {...(copyLabels
        ? { ref: startCopy, 'data-pds': 'copy', 'data-copy': copyText }
        : null)}
      className={cx('pds-code', className)}
      {...rest}
    >
      <pre tabIndex={0}>
        <code>{children}</code>
      </pre>
      {copyLabels && (
        <button
          type="button"
          className="pds-copy"
          data-done={copyLabels.copied}
          aria-live="polite"
        >
          {copyLabels.copy}
        </button>
      )}
    </figure>
  )
}

/** A row of logo plates, wrapping as often as it needs. */
export function Logos({ className, ...rest }: ComponentProps<'div'>) {
  return <div className={cx('pds-logos', className)} {...rest} />
}

export interface LogoTileProps extends Omit<
  ComponentProps<'img'>,
  'width' | 'height' | 'style'
> {
  src: string
  /** The company's name. Pass an empty string when it is written next to it. */
  alt: string
  size?: 38 | 46 | 52 | 64 | 72
}

/** A real logo on a white plate. Never recoloured, never redrawn. */
export function LogoTile({
  src,
  alt,
  size = 52,
  className,
  ...rest
}: LogoTileProps) {
  return (
    <img
      className={cx('pds-logo', className)}
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      style={vars({ '--plate': `${size}px` })}
      {...rest}
    />
  )
}

export interface AssetBadgeProps extends ComponentProps<'span'> {
  asset: InstrumentClass
}

/** The asset class of a row: a solid fill with its name. The only block of
 * colour on a pane. */
export function AssetBadge({ asset, className, ...rest }: AssetBadgeProps) {
  return (
    <span
      className={cx('pds-badge', hueClass(`asset-${asset}`), className)}
      {...rest}
    />
  )
}
