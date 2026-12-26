// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ChipGroup } from '@pairlens/design-system'
import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

/** Where each panel is on `trading-wide.webp`, in percent of the picture. */
const PANELS = [
  {
    value: 'chart',
    label: 'The chart',
    hue: 'iris',
    box: [4.1, 11.4, 72, 54.9],
  },
  {
    value: 'book',
    label: 'The order book',
    hue: 'gold',
    box: [77.4, 29.7, 21.8, 33.3],
  },
  {
    value: 'tape',
    label: 'The tape',
    hue: 'green',
    box: [4.1, 71.7, 72, 22.8],
  },
] as const
type Panel = (typeof PANELS)[number]['value']

/** Points at one panel at a time on a real screen. The page passes one
 * paragraph for each, in the same order, and the stylesheet shows the one that
 * goes with the choice. */
export default function ScreenTour({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<Panel>('chart')
  const { hue, box } = PANELS.find(({ value }) => value === chosen)!
  const [left, top, width, height] = box.map((part) => `${part}%`)
  return (
    <div className="docs-tour" data-panel={chosen}>
      <ChipGroup
        filled
        label="A panel to find"
        options={PANELS}
        value={chosen}
        onValueChange={setChosen}
      />
      <div className="docs-screen">
        <img
          src="/screens/trading-wide.webp"
          alt="The terminal, with the chart, the order book and the trade tape on screen"
          width={1600}
          height={1002}
          loading="lazy"
          decoding="async"
        />
        <span
          aria-hidden="true"
          style={
            {
              left,
              top,
              width,
              height,
              borderColor: `var(--field-${hue})`,
            } satisfies CSSProperties
          }
        />
      </div>
      <div className="docs-tour-words" aria-live="polite">
        {children}
      </div>
    </div>
  )
}
