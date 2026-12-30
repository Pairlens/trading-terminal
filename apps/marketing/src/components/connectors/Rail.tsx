// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The seventeen logos in a row, each of them a key. The solid block under the
// chosen one travels from logo to logo.
import { LogoTile } from '@pairlens/design-system'
import { cx } from '@pairlens/design-system/classes'
import { EXCHANGES, logoOf } from './exchanges'
import type { CSSProperties } from 'react'

export const ALL = 'all'

/** Where a logo stands, for one line, nine and six in a row. */
const place = (index: number) =>
  ({
    '--x18': index,
    '--x9': index % 9,
    '--y9': Math.floor(index / 9),
    '--x6': index % 6,
    '--y6': Math.floor(index / 6),
  }) as CSSProperties

export function Rail({
  label,
  pressed,
  shown = pressed,
  hasAll = false,
  isSmall = false,
  onPress,
}: {
  label: string
  pressed: string | null
  /** Where the block stands before anybody pressed one. */
  shown?: string | null
  /** Ends in a key for all of them at once. */
  hasAll?: boolean
  isSmall?: boolean
  onPress: (id: string) => void
}) {
  const at =
    shown === ALL
      ? EXCHANGES.length
      : EXCHANGES.findIndex(({ id }) => id === shown)
  return (
    <div
      className={cx('conn-rail', isSmall && 'conn-rail-small')}
      role="group"
      aria-label={label}
      style={place(at)}
    >
      {EXCHANGES.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === pressed}
          aria-label={name}
          title={name}
          onClick={() => onPress(id)}
        >
          <LogoTile
            src={logoOf(id)}
            alt=""
            size={64}
            loading={hasAll ? 'eager' : 'lazy'}
          />
        </button>
      ))}
      {hasAll && (
        <button
          type="button"
          className="conn-rail-all"
          aria-pressed={pressed === ALL}
          onClick={() => onPress(ALL)}
        >
          All
        </button>
      )}
    </div>
  )
}
