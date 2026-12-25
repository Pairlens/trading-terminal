// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { lazy as P } from 'react'
var s = {
  id: 'dev-starter',
  name: 'Dev Starter',
  version: '0.1.1',
  author: 'Pairlens',
  description:
    'A starter plugin demonstrating the Plugin SDK. Use it as a template for building your own plugins',
  homepage: 'https://pairlens.finance',
  capabilities: [],
  config: {},
  contributes: {
    panels: [
      {
        id: 'hello',
        label: 'Hello World',
        icon: 'Sparkles',
        category: 'discovery',
        description: 'A demo panel showing SDK hooks in action',
      },
    ],
    commands: [
      { id: 'greet', label: 'Dev Starter: Say Hello', icon: 'Sparkles' },
    ],
  },
}
import { useState as g } from 'react'
import {
  useAuth as m,
  useNotify as f,
  usePanePair as y,
  usePluginHost as v,
} from '@pairlens/plugin-sdk'
import { Badge as l, Button as h } from '@pairlens/ui'
import { jsx as t, jsxs as e } from 'react/jsx-runtime'
function r() {
  let n = y(),
    { isAuthenticated: i } = m(),
    o = f(),
    p = v(),
    [a, d] = g(0)
  return e('div', {
    style: {
      padding: 16,
      display: 'flex',
      flexDirection: 'column',
      gap: 12,
      height: '100%',
    },
    children: [
      e('div', {
        style: { display: 'flex', alignItems: 'center', gap: 8 },
        children: [
          t('span', {
            style: { fontSize: 16 },
            children: 'Dev Starter Plugin',
          }),
          t(l, { variant: 'secondary', children: 'v0.1.1' }),
        ],
      }),
      e('div', {
        style: {
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          fontSize: 13,
          color: 'var(--quiet)',
        },
        children: [
          e('div', {
            children: [
              e('span', {
                style: { fontWeight: 500, color: 'var(--foreground)' },
                children: ['Active pair:', ' '],
              }),
              n
                ? t('span', {
                    style: { fontFamily: 'monospace', color: 'var(--primary)' },
                    children: n.pairKey,
                  })
                : t('span', {
                    style: { opacity: 0.5 },
                    children: 'none selected',
                  }),
            ],
          }),
          e('div', {
            children: [
              e('span', {
                style: { fontWeight: 500, color: 'var(--foreground)' },
                children: ['Market:', ' '],
              }),
              t('span', {
                style: { fontFamily: 'monospace' },
                children: n?.market ?? '—',
              }),
            ],
          }),
          e('div', {
            style: { display: 'flex', alignItems: 'center', gap: 6 },
            children: [
              t('span', {
                style: { fontWeight: 500, color: 'var(--foreground)' },
                children: 'Authenticated:',
              }),
              t(l, {
                variant: i ? 'default' : 'destructive',
                children: i ? 'yes' : 'no',
              }),
            ],
          }),
          e('div', {
            children: [
              e('span', {
                style: { fontWeight: 500, color: 'var(--foreground)' },
                children: ['Plugin ID:', ' '],
              }),
              t('span', {
                style: { fontFamily: 'monospace' },
                children: p.pluginId,
              }),
            ],
          }),
        ],
      }),
      t('div', {
        style: { marginTop: 8 },
        children: e(h, {
          size: 'sm',
          onClick: () => {
            ;(d((c) => c + 1),
              o(`Button clicked ${a + 1} time${a === 0 ? '' : 's'}`, {
                type: 'success',
              }))
          },
          children: ['Click me (', a, ')'],
        }),
      }),
      t('div', {
        style: {
          marginTop: 'auto',
          fontSize: 10,
          color: 'var(--quiet)',
          opacity: 0.5,
        },
        children:
          'This panel is loaded dynamically and styled with the @pairlens/ui design system + @pairlens/plugin-sdk hooks (pair, auth, notifications).',
      }),
    ],
  })
}
var H = s
function I(n) {
  return {
    manifest: n,
    status: 'installed',
    config: {},
    execute: async (i) => null,
    executeCommand: (i, o) => {
      if (i === 'greet')
        console.log('[dev-starter] Hello from the Dev Starter plugin!', o)
    },
    getContributedComponents: () => ({
      hello: P(() => Promise.resolve({ default: r })),
    }),
  }
}
export { I as createPlugin, H as manifest }
