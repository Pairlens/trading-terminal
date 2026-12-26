// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { LogoTile } from '@pairlens/design-system'
import { cx, ground } from '@pairlens/design-system/classes'
import { linkTo, noteOf, slugOf } from './catalog'
import type { CSSProperties, ReactNode } from 'react'
import type { Family } from './catalog'

/** One family on the shelf: how many, what they do, and every logo. Each opens
 * the page of its plugin. */
export function PluginCard({
  family,
  title,
  text,
  columns,
  rows,
  size,
  className,
  children,
}: {
  family: Family
  /** What follows the number: "crypto exchanges". */
  title: ReactNode
  text?: string
  /** Logos next to each other on a wide screen. */
  columns?: number
  /** A name to the right of its logo, for the narrow cards. */
  rows?: boolean
  size: 'big' | 'medium' | 'small'
  className?: string
  /** One more item for the list. */
  children?: ReactNode
}) {
  const id = `family-${family.id}`
  return (
    <section
      className={cx('plug-card', ground(family.on), className)}
      aria-labelledby={id}
    >
      <h3 id={id} className={`plug-${size}`}>
        {family.plugins.length} {title}
      </h3>
      {text && <p>{text}</p>}
      <ul
        className={rows ? 'plug-rows' : 'plug-grid'}
        style={{ '--columns': columns } as CSSProperties}
      >
        {family.plugins.map((plugin) => {
          const note = noteOf(plugin, rows ? undefined : 'boards')
          return (
            <li key={plugin.id}>
              <a {...linkTo(plugin)}>
                <LogoTile
                  src={plugin.logo}
                  alt=""
                  size={72}
                  data-travels={slugOf(plugin.id)}
                />
                <span>
                  <b>{plugin.name}</b>
                  {note}
                </span>
              </a>
            </li>
          )
        })}
        {children}
      </ul>
    </section>
  )
}
