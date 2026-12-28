// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The commands that work without a key, each with an answer it really gave.
import { useState } from 'react'
import { Answered } from './Answered'
import { READS } from './content'
import type { CSSProperties } from 'react'
import { Typed } from '@/components/Typed'
import { track } from '@/scripts/analytics-events'

export default function Commands() {
  const [at, setAt] = useState(0)
  const { command, answer, does: what } = READS[at]
  return (
    <div className="headless-commands">
      <div
        role="group"
        aria-label="A command"
        className="headless-names"
        style={{ '--at': at } as CSSProperties}
      >
        {READS.map(({ id, name, does }, index) => (
          <button
            key={id}
            type="button"
            aria-pressed={index === at}
            onClick={() => {
              setAt(index)
              track('command_viewed', { command: id })
            }}
          >
            <b>{name}</b>
            <span>
              <Typed text={does} />
            </span>
          </button>
        ))}
      </div>
      {/* On a phone the names stand side by side, and this is about the one that
          was pressed. */}
      <p className="headless-what" aria-hidden="true">
        <Typed text={what} />
      </p>
      <Answered command={command} answer={answer} />
    </div>
  )
}
