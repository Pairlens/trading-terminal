// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'

import type { AgentsSetting } from '@/lib/agents/connected'
import {
  agentsSetting,
  onAgentsChange,
  onUse,
  usedAt,
} from '@/lib/agents/connected'

/** Who may come in, kept up with every window. */
export function useConnectedAgents(): AgentsSetting {
  const [setting, setSetting] = useState(agentsSetting)
  useEffect(() => onAgentsChange(setSetting), [])
  return setting
}

/** When each one last asked for something, by id. */
export function useAgentUse(): Record<string, number> {
  const [used, setUsed] = useState(usedAt)
  useEffect(() => onUse(setUsed), [])
  return used
}
