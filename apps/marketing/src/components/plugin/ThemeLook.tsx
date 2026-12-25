// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The two photos of a theme, one behind the other, and the switch between them.
import { Button } from '@pairlens/design-system'
import { useState } from 'react'
import type { Photo } from './page'

export default function ThemeLook({
  dark,
  light,
}: {
  dark: Photo
  light: Photo
}) {
  const [day, setDay] = useState(false)
  return (
    <div className="plugin-looks">
      <div className="plugin-looks-switch" role="group" aria-label="Look">
        {[false, true].map((it) => (
          <Button
            key={String(it)}
            variant={day === it ? undefined : 'second'}
            aria-pressed={day === it}
            onClick={() => setDay(it)}
          >
            {it ? 'Light' : 'Dark'}
          </Button>
        ))}
      </div>
      <div className="plugin-window" data-day={day ? '' : undefined}>
        <img {...dark} alt={day ? '' : dark.alt} />
        <img {...light} alt={day ? light.alt : ''} />
      </div>
    </div>
  )
}
