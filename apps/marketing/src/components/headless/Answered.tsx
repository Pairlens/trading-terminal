// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { CodeBlock } from '@pairlens/design-system'
import { code } from '@pairlens/design-system/classes'
import { Typed } from '@/components/Typed'

/** Names, words and numbers of an answer, each in the tint of its kind. What is
 * no JSON is left alone. */
export function tinted(answer: string) {
  if (!/^[[{]/.test(answer)) return answer
  return answer.split(/("[^"\n]*"(?::)?|-?\d[\d.]*)/).map((part, index) =>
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
export function Answered({
  command,
  answer,
}: {
  command: string
  answer: string
}) {
  return (
    <CodeBlock copyText={command} key={command}>
      <span className="headless-typed">
        <span className={code.quiet}>$ </span>
        <span className={code.key}>
          <Typed text={command} />
        </span>
      </span>
      {tinted(answer)}
    </CodeBlock>
  )
}
