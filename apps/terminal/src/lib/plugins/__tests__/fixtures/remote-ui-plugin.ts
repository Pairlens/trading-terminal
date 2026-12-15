// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A small plugin with one remote panel, bundled by the sandbox integration
 * test exactly the way the registry bundles a community plugin. It counts
 * presses and asks the terminal to open a pair, so the test can drive both a
 * callback and an intent through the real worker.
 */
import {
  Button,
  Stack,
  Text,
  definePanels,
  h,
  useActions,
  usePanePair,
  useState,
} from '@pairlens/plugin-ui'

export const manifest = {
  id: 'fixture-remote-ui',
  name: 'Remote UI fixture',
  version: '1.0.0',
  author: 'pairlens',
  description: 'Test fixture',
  capabilities: [],
  config: {},
  network: { hosts: ['127.0.0.1', 'localhost'] },
  contributes: {
    panels: [
      {
        id: 'counter',
        label: 'Counter',
        icon: 'Hash',
        category: 'tools',
        render: 'remote',
        requires: ['workspace:active-pair'],
      },
    ],
  },
}

function Counter() {
  const [count, setCount] = useState(0)
  const pair = usePanePair()
  const actions = useActions()
  return h(
    Stack,
    { gap: 'sm' },
    h(Text, { variant: 'mono' }, pair ? pair.key : 'no pair'),
    h(Text, {}, `count ${count}`),
    h(Button, { onPress: () => setCount((c) => c + 1) }, 'Add'),
    h(Button, { onPress: () => actions.openPair('ETH-USDT') }, 'Open'),
  )
}

export function createPlugin() {
  return {
    execute: async () => null,
    ui: definePanels({ counter: Counter }),
  }
}
