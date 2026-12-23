// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ChipGroup, CodeBlock } from '@pairlens/design-system'
import { code } from '@pairlens/design-system/classes'
import { useState } from 'react'
import { MANAGERS, PACKAGE } from './examples'

export default function Install() {
  const [manager, setManager] =
    useState<(typeof MANAGERS)[number]['value']>('npm')
  const { command } = MANAGERS.find(({ value }) => value === manager)!
  return (
    <div className="charts-install">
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
      <p>Nothing else gets installed with it. React is optional.</p>
    </div>
  )
}
