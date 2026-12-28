// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { SquareTerminal } from 'lucide-react'

import type { AgentApp } from '@/lib/agents/connected'
import { PluginMark } from '@/components/plugins/plugin-mark'
import { APP_NAMES } from '@/lib/agents/apps'

/** The maker's logo, which the terminal has from its own AI connections. */
const LOGOS: Partial<Record<AgentApp, string>> = {
  'claude-code': 'anthropic-inference',
  codex: 'openai-inference',
  'grok-build': 'xai-inference',
}

export function AgentMark({
  app,
  size = 26,
}: {
  app: AgentApp
  size?: number
}) {
  const id = LOGOS[app]
  return id && app !== 'other' ? (
    <span aria-hidden className="shrink-0">
      <PluginMark id={id} name={APP_NAMES[app]} size={size} />
    </span>
  ) : (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-pick bg-raised text-foreground"
    >
      <SquareTerminal className="size-[62%]" />
    </span>
  )
}
