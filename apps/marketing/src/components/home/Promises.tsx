// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { FactList } from '@pairlens/design-system'
import { type } from '@pairlens/design-system/classes'

const PROMISES = [
  {
    promise: 'It is free.',
    proof:
      'There is no paid tier, and Pairlens adds no commission to your trades.',
  },
  {
    promise: 'Keys stay home.',
    proof:
      'They sit in the system keychain on desktop, or in an encrypted vault in your browser.',
  },
  {
    promise: 'Orders go direct.',
    proof:
      'From your machine to the exchange you chose, with no relay in between.',
  },
  {
    promise: 'Every line is public.',
    proof: (
      <>
        Read the source, or run your own build.{' '}
        <a className={type.link} href="/licensing">
          See the license
        </a>
      </>
    ),
  },
  {
    promise: 'The AI asks first.',
    proof: 'It reads the market and prepares the order. You press the button.',
  },
]

/** What stands behind "No catch." */
export function Promises() {
  return <FactList facts={PROMISES} />
}
