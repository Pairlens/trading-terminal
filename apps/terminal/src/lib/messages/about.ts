// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a message is about: the mark and the colour of a page on the rail, and
 * the way back into it. Spread it into the options:
 *
 *     toast.success(t('…'), { ...ABOUT.plugins, description: name })
 */
import {
  Bell,
  Bot,
  Layers,
  LogIn,
  Plug,
  Sparkles,
  SquareFunction,
  Store,
  Telescope,
  Workflow,
} from 'lucide-react'

import type { MessageContent } from './messages-store'

type About = Pick<MessageContent, 'icon' | 'color' | 'home'>

export const ABOUT = {
  notifications: {
    icon: Bell,
    color: 'var(--section-notifications)',
    home: 'notifications',
  },
  workflows: {
    icon: Workflow,
    color: 'var(--section-workflows)',
    home: 'workflows',
  },
  indicators: {
    icon: SquareFunction,
    color: 'var(--section-indicators)',
    home: 'indicators',
  },
  research: {
    icon: Telescope,
    color: 'var(--section-research)',
    home: 'research',
  },
  bots: { icon: Bot, color: 'var(--section-bots)', home: 'bots' },
  plugins: { icon: Plug, color: 'var(--section-plugins)', home: 'plugins' },
  workspaces: {
    icon: Layers,
    color: 'var(--section-workspaces)',
    home: 'workspaces',
  },
  workspaceStore: {
    icon: Store,
    color: 'var(--section-workspace-store)',
    home: 'workspace-store',
  },
  /** Iris is the assistant's, and only the assistant's. */
  assistant: { icon: Sparkles, color: 'var(--field-iris)' },
  signIn: { icon: LogIn },
} satisfies Record<string, About>
