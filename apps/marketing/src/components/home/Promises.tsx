// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { FactList } from '@pairlens/design-system'
import { type } from '@pairlens/design-system/classes'

const PROMISES = [
  {
    promise: 'No subscription.',
    proof: 'All features included. No extra commission from Pairlens.',
  },
  {
    promise: 'Your keys stay local.',
    proof:
      'Exchange keys stay in your desktop keychain or encrypted browser vault.',
  },
  {
    promise: 'You keep your funds.',
    proof: 'Your device sends orders directly to your exchange or broker.',
  },
  {
    promise: 'The code is public.',
    proof: (
      <>
        Read the code or run your own build.{' '}
        <a className={type.link} href="/licensing">
          See the license
        </a>
      </>
    ),
  },
  {
    promise: 'You control approvals.',
    proof:
      'AI orders need your confirmation by default. Risk limits always apply.',
  },
]

/** Cost, custody and control on the homepage. */
export function Promises() {
  return <FactList facts={PROMISES} />
}
