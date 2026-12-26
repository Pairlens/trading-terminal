// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { FactList } from '@pairlens/design-system'
import { type } from '@pairlens/design-system/classes'

const PROMISES = [
  {
    promise: 'No subscription.',
    proof: 'All features are included. The desktop app is free too.',
  },
  {
    promise: 'No commission.',
    proof:
      'Pairlens takes no cut of your trades. Your exchange or broker may still charge fees.',
  },
  {
    promise: 'You keep your funds.',
    proof: 'Your money stays with your exchange or broker, or in your wallet.',
  },
  {
    promise: 'Your choice of AI.',
    proof:
      'Use your own provider or a local model. AI orders need your approval by default. Risk limits always apply.',
  },
  {
    promise: 'Run your own build.',
    proof: (
      <>
        Modify the terminal or host it yourself.{' '}
        <a className={type.link} href="/licensing">
          See the license
        </a>
      </>
    ),
  },
]

/** What the free terminal includes and where other fees can apply. */
export function Promises() {
  return <FactList facts={PROMISES} />
}
