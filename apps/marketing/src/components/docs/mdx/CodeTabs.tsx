// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ChipGroup, CodeBlock } from '@pairlens/design-system'
import { code as tint } from '@pairlens/design-system/classes'
import { Fragment, useState } from 'react'

type Tab = { label: string; code: string }

/** The same command for different tools. A line that starts with "$ " is a
 * command: the sign is shown and not copied. */
export function CodeTabs({ tabs }: { tabs: Array<Tab> }) {
  const [chosen, setChosen] = useState(tabs[0].label)
  const { code } = tabs.find(({ label }) => label === chosen) ?? tabs[0]
  const lines = code.split('\n')
  return (
    <div className="docs-tabs">
      {tabs.length > 1 && (
        <ChipGroup
          filled
          label="Which command"
          options={tabs.map(({ label }) => ({ value: label, label }))}
          value={chosen}
          onValueChange={setChosen}
        />
      )}
      <CodeBlock key={chosen} copyText={code.replace(/^\$ /gm, '')}>
        {lines.map((line, index) => (
          <Fragment key={index}>
            {line.startsWith('$ ') ? (
              <>
                <span className={tint.quiet}>$ </span>
                {line.slice(2)}
              </>
            ) : (
              line
            )}
            {index < lines.length - 1 && '\n'}
          </Fragment>
        ))}
      </CodeBlock>
    </div>
  )
}
