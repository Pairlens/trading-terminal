// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The venues that are closed in a country, together by the reason why. */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { closedByReason } from './venue-wall'
import type { WallTile } from './venue-wall'

export function ClosedList({
  tiles,
  className,
}: {
  tiles: ReadonlyArray<WallTile>
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const groups = closedByReason(tiles, t)
  if (groups.length === 0) return null
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' })
  return (
    <dl className={cn('grid gap-2 text-[13.5px] leading-[1.35]', className)}>
      {groups.map(({ reason, venues }) => (
        <div key={reason}>
          <dt className="font-semibold">{list.format(venues)}</dt>
          <dd className="text-quiet">{reason}</dd>
        </div>
      ))}
    </dl>
  )
}
