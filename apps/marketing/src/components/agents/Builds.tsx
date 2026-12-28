// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ChipGroup } from '@pairlens/design-system'
import { cx, hue } from '@pairlens/design-system/classes'
import { useState } from 'react'
import Session from './Session'
import { BUILDS } from './sessions'
import { track } from '@/scripts/analytics-events'

const HUES = { order: 'cyan', indicator: 'iris', board: 'orange' } as const

/** The things an agent makes that stay, one film each. */
export default function Builds() {
  const [id, setId] = useState(BUILDS[0].id)
  const session = BUILDS.find((it) => it.id === id)!
  return (
    <div className="agents-builds">
      <ChipGroup
        label="What it builds"
        options={BUILDS.map((it) => ({
          value: it.id,
          label: it.name,
          hue: HUES[it.id],
        }))}
        value={id}
        onValueChange={(next) => {
          setId(next)
          track('agent_example_opened', { example: next })
        }}
      />
      <div className={cx('agents-piece', hue(HUES[id]))}>
        <Session key={id} session={session} />
      </div>
    </div>
  )
}
