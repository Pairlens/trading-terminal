// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// From nothing to live prices: one command, and four programs to paste, each
// next to what it gives.
import { ChipGroup, CodeBlock, Step } from '@pairlens/design-system'
import { code, cx, ground } from '@pairlens/design-system/classes'
import { useState } from 'react'
import Candles from './Candles'
import { PACKAGE } from './exchanges'
import { PROGRAMS } from './examples'
import type { CSSProperties } from 'react'
import type { Runs } from './examples'
import { ScriptCode } from '@/components/charts/ScriptCode'
import { MANAGERS } from '@/components/charts/frameworks'
import { track } from '@/scripts/analytics-events'

export default function Start() {
  const [manager, setManager] =
    useState<(typeof MANAGERS)[number]['value']>('npm')
  const { command } = MANAGERS.find(({ value }) => value === manager)!
  const [runs, setRuns] = useState<Runs>('prices')
  const program = PROGRAMS.find((one) => one.runs === runs)!

  return (
    <div className="conn-start">
      <Step number={1} hue="green" as="h3">
        Install it
      </Step>
      <div className="conn-install">
        <ChipGroup
          filled
          label="Package manager"
          options={MANAGERS}
          value={manager}
          onValueChange={setManager}
        />
        <CodeBlock key={manager} copyText={`${command} ${PACKAGE}`}>
          <span className={code.key}>{command}</span> {PACKAGE}
        </CodeBlock>
        <p>
          For browsers, Node 22 and later, Bun and Deno. It brings two small
          packages, for signatures.
        </p>
      </div>
      <Step number={2} hue="orange" as="h3">
        Paste one of these
      </Step>
      <div className="conn-programs">
        <ChipGroup
          filled
          label="Programs"
          options={PROGRAMS.map((one) => ({
            value: one.runs,
            label: one.label,
          }))}
          value={runs}
          onValueChange={(next) => {
            setRuns(next)
            track('code_example_viewed', {
              example: next,
              framework: 'connectors',
            })
          }}
        />
        <div className="conn-pair">
          <CodeBlock key={runs} copyText={program.code}>
            <ScriptCode source={program.code} />
          </CodeBlock>
          {program.prints ? (
            <div className={cx('dark conn-prints', ground('panel'))}>
              <header>
                <p>What it prints</p>
              </header>
              <pre tabIndex={0}>
                <code>
                  <span className={code.quiet}>$ </span>
                  <span className={code.key}>node {runs}.ts</span>
                  {program.prints.split('\n').map((line, at) => (
                    <span
                      key={`${runs} ${at}`}
                      style={{ '--at': at } as CSSProperties}
                    >
                      {line}
                    </span>
                  ))}
                </code>
              </pre>
            </div>
          ) : (
            <Candles />
          )}
        </div>
        <p className="conn-note" aria-live="polite">
          {program.note}
        </p>
      </div>
    </div>
  )
}
