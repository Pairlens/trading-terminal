// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
var g = (e, n, o) => () => {
  if (e)
    try {
      n = e((e = 0))
    } catch (s) {
      o = [s]
    }
  if (o) throw o[0]
  return n
}
import { useCallback as C, useState as P } from 'react'
import { usePluginService as R } from '@pairlens/plugin-sdk'
import { jsx as t, jsxs as r, Fragment as w } from 'react/jsx-runtime'
function D() {
  let e = R('dev-sync:display'),
    [n, o] = P(0),
    s = C(() => {
      ;(e?.ping(), o((i) => i + 1))
    }, [e]),
    a = e !== null
  return r('div', {
    style: {
      padding: 16,
      display: 'flex',
      flexDirection: 'column',
      gap: 12,
      height: '100%',
    },
    children: [
      r('div', {
        style: { display: 'flex', alignItems: 'center', gap: 8 },
        children: [
          t('span', {
            style: { fontSize: 14, fontWeight: 600 },
            children: 'Sync Controller',
          }),
          t('span', {
            style: {
              fontSize: 10,
              padding: '1px 6px',
              borderRadius: 9999,
              background: a ? 'var(--secondary)' : 'var(--well)',
              color: a ? 'var(--secondary-foreground)' : 'var(--quiet)',
            },
            children: a ? 'connected' : 'waiting for display',
          }),
        ],
      }),
      !a
        ? r('div', {
            style: {
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              color: 'var(--quiet)',
              fontSize: 12,
              textAlign: 'center',
            },
            children: [
              t('span', { style: { fontSize: 24 }, children: '\uD83D\uDD0C' }),
              t('span', { children: 'Add a "Sync Display" panel to connect' }),
              t('span', {
                style: { fontSize: 10, opacity: 0.6 },
                children:
                  'The display registers "dev-sync:display" in the Service Registry',
              }),
            ],
          })
        : r(w, {
            children: [
              r('div', {
                children: [
                  t('div', {
                    style: {
                      fontSize: 11,
                      color: 'var(--quiet)',
                      marginBottom: 6,
                    },
                    children: 'Set color',
                  }),
                  t('div', {
                    style: { display: 'flex', gap: 6, flexWrap: 'wrap' },
                    children: k.map((i) =>
                      t(
                        'button',
                        {
                          onClick: () => e.setColor(i.value),
                          style: {
                            padding: '4px 10px',
                            fontSize: 11,
                            borderRadius: 'calc(var(--radius) * 5 / 6)',
                            border: 'none',
                            background: 'var(--well)',
                            color: i.value,
                            cursor: 'pointer',
                          },
                          children: i.label,
                        },
                        i.value,
                      ),
                    ),
                  }),
                ],
              }),
              r('div', {
                children: [
                  t('div', {
                    style: {
                      fontSize: 11,
                      color: 'var(--quiet)',
                      marginBottom: 6,
                    },
                    children: 'Set message',
                  }),
                  t('div', {
                    style: { display: 'flex', flexDirection: 'column', gap: 4 },
                    children: z.map((i) =>
                      t(
                        'button',
                        {
                          onClick: () => e.setMessage(i),
                          style: {
                            padding: '4px 10px',
                            fontSize: 11,
                            borderRadius: 'calc(var(--radius) * 5 / 6)',
                            border: 'none',
                            background: 'var(--well)',
                            color: 'var(--foreground)',
                            cursor: 'pointer',
                            textAlign: 'left',
                          },
                          children: i,
                        },
                        i,
                      ),
                    ),
                  }),
                ],
              }),
              t('div', {
                style: { marginTop: 'auto' },
                children: r('button', {
                  onClick: s,
                  style: {
                    padding: '6px 14px',
                    fontSize: 12,
                    borderRadius: 'calc(var(--radius) * 5 / 6)',
                    border: 'none',
                    background: 'var(--primary)',
                    color: 'var(--primary-foreground)',
                    cursor: 'pointer',
                    width: '100%',
                  },
                  children: ['Ping display (', n, ')'],
                }),
              }),
            ],
          }),
      t('div', {
        style: { fontSize: 10, color: 'var(--quiet)', opacity: 0.5 },
        children:
          "Uses usePluginService('dev-sync:display') to discover the display",
      }),
    ],
  })
}
var k, z
var f = g(() => {
  ;((k = [
    { label: 'Cyan', value: '#4fc4cf' },
    { label: 'Green', value: '#8fcf5a' },
    { label: 'Amber', value: '#ddb049' },
    { label: 'Rose', value: '#ff5da2' },
    { label: 'Violet', value: '#a99bff' },
  ]),
    (z = [
      'Hello from Controller!',
      'Service Registry is working',
      'Cross-panel sync demo',
      'Plugins can talk to each other',
    ]))
})
import {
  useCallback as M,
  useEffect as q,
  useRef as A,
  useState as c,
} from 'react'
import { useServiceRegistry as I } from '@pairlens/plugin-sdk'
import { jsx as l, jsxs as d } from 'react/jsx-runtime'
function E() {
  let e = I(),
    [n, o] = c('#4fc4cf'),
    [s, a] = c('Waiting for commands...'),
    [i, b] = c(0),
    [x, u] = c(!1),
    h = A(n)
  h.current = n
  let v = M(() => {
    ;(b((p) => p + 1), u(!0), setTimeout(() => u(!1), 300))
  }, [])
  return (
    q(() => {
      let p = {
        setColor: (y) => o(y),
        setMessage: (y) => a(y),
        ping: () => v(),
      }
      return e.register('dev-sync:display', p)
    }, [e, v]),
    d('div', {
      style: {
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        height: '100%',
        transition: 'background-color 0.3s',
        backgroundColor: x
          ? 'color-mix(in srgb, var(--primary) 15%, transparent)'
          : 'transparent',
      },
      children: [
        d('div', {
          style: { display: 'flex', alignItems: 'center', gap: 8 },
          children: [
            l('span', {
              style: { fontSize: 14, fontWeight: 600 },
              children: 'Sync Display',
            }),
            l('span', {
              style: {
                fontSize: 10,
                padding: '1px 6px',
                borderRadius: 9999,
                background: 'var(--secondary)',
                color: 'var(--secondary-foreground)',
              },
              children: 'service registered',
            }),
          ],
        }),
        d('div', {
          style: {
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
            borderRadius: 'calc(var(--radius) * 7 / 6)',
            background: 'var(--well)',
            transition: 'all 0.3s',
          },
          children: [
            l('div', {
              style: {
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: n,
                transition: 'background 0.3s',
              },
            }),
            l('div', {
              style: {
                fontSize: 14,
                fontWeight: 500,
                color: 'var(--foreground)',
                textAlign: 'center',
              },
              children: s,
            }),
            i > 0 &&
              d('div', {
                style: {
                  fontSize: 11,
                  color: 'var(--quiet)',
                  fontFamily: 'monospace',
                },
                children: ['pings received: ', i],
              }),
          ],
        }),
        l('div', {
          style: { fontSize: 10, color: 'var(--quiet)', opacity: 0.5 },
          children:
            'Registers "dev-sync:display" via useServiceRegistry().register()',
        }),
      ],
    })
  )
}
var m = () => {}
import { lazy as S } from 'react'
var j = {
  id: 'dev-sync',
  name: 'Dev Sync',
  version: '0.1.1',
  author: 'Pairlens',
  description:
    'Demonstrates cross-panel communication via the Service Registry: one panel controls another',
  homepage: 'https://pairlens.finance',
  capabilities: [],
  config: {},
  contributes: {
    panels: [
      {
        id: 'controller',
        label: 'Sync Controller',
        icon: 'Radio',
        category: 'discovery',
        description:
          'Sends commands to the Sync Display panel via the Service Registry',
      },
      {
        id: 'display',
        label: 'Sync Display',
        icon: 'Monitor',
        category: 'discovery',
        description:
          'Receives and renders commands from the Sync Controller panel',
      },
    ],
  },
}
function J(e) {
  return {
    manifest: e,
    status: 'installed',
    config: {},
    execute: async (n) => null,
    getContributedComponents: () => ({
      controller: S(() =>
        Promise.resolve()
          .then(() => (f(), {}))
          .then((n) => ({ default: D })),
      ),
      display: S(() =>
        Promise.resolve()
          .then(() => (m(), {}))
          .then((n) => ({ default: E })),
      ),
    }),
  }
}
export { J as createPlugin, j as manifest }
