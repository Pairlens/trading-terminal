// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ChipGroup, CodeBlock } from '@pairlens/design-system'
import { code } from '@pairlens/design-system/classes'
import { useState } from 'react'
import { Typed } from './Typed'
import { COMMANDS } from './content'
import { track } from '@/scripts/analytics-events'

/** Names, words and numbers of an answer, each in the tint of its kind. */
function tinted(json: string) {
  return json.split(/("[^"\n]*"(?::)?|-?\d[\d.]*)/).map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      <span
        key={index}
        className={
          part.endsWith(':')
            ? code.quiet
            : part.startsWith('"')
              ? code.string
              : code.number
        }
      >
        {part}
      </span>
    ),
  )
}

/** A command of the `pairlens` tool and what it answered. */
export default function CommandLine() {
  const [id, setId] = useState(COMMANDS[0].id)
  const { command, answer } = COMMANDS.find((it) => it.id === id)!
  return (
    <div className="agents-command">
      <ChipGroup
        label="A command"
        options={COMMANDS.map(({ id: value, name }) => ({
          value,
          label: name,
        }))}
        value={id}
        onValueChange={(next) => {
          setId(next)
          track('agent_command_viewed', { command: next })
        }}
      />
      <CodeBlock copyText={command} key={id}>
        <span className="agents-typed">
          <span className={code.quiet}>$ </span>
          <span className={code.key}>
            <Typed>{command}</Typed>
          </span>
        </span>
        {tinted(answer)}
      </CodeBlock>
    </div>
  )
}
