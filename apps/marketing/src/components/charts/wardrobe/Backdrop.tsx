// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { backdropOf } from './backdrops'
import { tintsOf } from './costumes'
import type { Costume } from './costumes'

export function Backdrop({ wears }: { wears: Costume }) {
  return (
    <div className="wardrobe-behind" key={wears.backdrop} aria-hidden="true">
      {backdropOf(wears.backdrop)
        .layers(tintsOf(wears))
        .map(({ style, drift }, at) => (
          <i
            key={at}
            data-drifts={drift ? '' : undefined}
            style={{
              ...style,
              ...(drift && {
                // As much bigger as it moves, so no edge of it ever shows.
                inset: `${-Math.abs(drift.y ?? 0)}px ${-Math.abs(drift.x ?? 0)}px`,
                '--x': `${drift.x ?? 0}px`,
                '--y': `${drift.y ?? 0}px`,
                animationDuration: `${drift.seconds}s`,
              }),
            }}
          />
        ))}
    </div>
  )
}
