// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ChipGroup, CodeBlock } from '@pairlens/design-system'
import { code } from '@pairlens/design-system/classes'
import { useState } from 'react'
import { CLIENTS, SETUP, TOKEN } from './content'
import type { Client } from './content'
import { Typed } from '@/components/Typed'
import { track } from '@/scripts/analytics-events'

/** What each agent is given. It cannot be copied here, because the token in it
 * is made by the app. */
export default function Connect() {
  const [id, setId] = useState<Client['id']>('claude-code')
  const { where } = CLIENTS.find((client) => client.id === id)!
  const [before, after] = SETUP[id].split(TOKEN)
  return (
    <div className="mcp-setup">
      <ChipGroup
        label="Your agent"
        options={CLIENTS.map(({ id: value, name, logo }) => ({
          value,
          label: name,
          icon: logo && (
            <img src={`/logos/${logo}.webp`} alt="" width="24" height="24" />
          ),
        }))}
        value={id}
        onValueChange={(next) => {
          setId(next)
          track('agent_client_picked', { client: next })
        }}
      />
      <p>{where}</p>
      <CodeBlock copyLabels={false} key={id}>
        <Typed text={before} />
        <span className={code.string}>{TOKEN}</span>
        {after}
      </CodeBlock>
    </div>
  )
}
