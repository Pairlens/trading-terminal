// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the command line says about live orders before, while and after somebody
// allows them.
import { ChipGroup } from '@pairlens/design-system'
import { useState } from 'react'
import { Answered } from './Answered'
import { LIMITS } from './content'
import { track } from '@/scripts/analytics-events'

export default function Limits() {
  const [id, setId] = useState(LIMITS[0].id)
  const { command, answer } = LIMITS.find((it) => it.id === id)!
  return (
    <div className="headless-limits">
      <ChipGroup
        label="A live order"
        options={LIMITS.map(({ id: value, name }) => ({ value, label: name }))}
        value={id}
        onValueChange={(next) => {
          setId(next)
          track('command_viewed', { command: next })
        }}
      />
      <Answered command={command} answer={answer} />
    </div>
  )
}
