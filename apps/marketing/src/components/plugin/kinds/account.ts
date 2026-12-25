// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What is the same wherever an account is opened with an API key.
import { factsOf } from './common'
import type { Photo, Promises, Question, Steps } from '../page'

/** "Key, Secret and Passphrase" */
const fieldsOf = (id: string): string =>
  (factsOf(id).key?.fields ?? [])
    .map((field) => field.replace(/^API (?=Secret|Key$)/, ''))
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1')

export function oneKey({
  id,
  name,
  practice,
  permission,
  place = `your settings on ${name}`,
  photo,
  guide,
}: {
  id: string
  name: string
  practice: boolean
  /** What the key may do: "read your account and trade". */
  permission: string
  /** Where they make it. */
  place?: string
  photo?: Photo
  guide?: Steps['guide']
}): Steps {
  const amount = factsOf(id).key?.fields.length === 3 ? 'Three' : 'Two'
  return {
    question: 'How do I connect my account?',
    answer: 'One key.',
    steps: [
      {
        title: `Make it on ${name}`,
        text: `An API key is a password for programs. In ${place}, make one that may ${permission}. ${id === 'alpaca-market-connector' ? 'Start with the practice account: no money, no paperwork.' : 'Leave withdrawals off: Pairlens never needs them.'}`,
      },
      {
        title: 'Paste it in Accounts',
        text: `${amount} fields: ${fieldsOf(id)}. ${practice ? 'Say whether it is a real account or a practice one, give it a name, done.' : 'Give the account a name, done.'}`,
      },
      {
        title: 'Trade from the chart',
        text: `Your balance loads and the order ticket opens. Delete the key whenever you like, here or on ${name}.`,
      },
    ],
    photo,
    guide: guide ?? {
      label: 'The whole guide',
      href: '/docs/connect-an-exchange',
    },
  }
}

export const onlyThem = (
  name: string,
  on: Promises['on'],
  answer = `Only ${name}.`,
): Promises => ({
  question: 'Who sees my orders?',
  answer,
  on,
  facts: [
    {
      name: 'Straight there',
      text: `Prices and orders go from your device to ${name} and back. No server of ours stands in between.`,
    },
    {
      name: 'The key stays home',
      text: 'It lives in the keychain of your computer, or encrypted in your browser. It is never sent to us.',
    },
    {
      name: 'Nothing on top',
      text: `You pay ${name} its own fee. Pairlens adds nothing to a trade.`,
    },
  ],
})

export const noFee = (name: string): Question => ({
  question: `Does Pairlens take a fee on my ${name} trades?`,
  answer: `No. You pay ${name} the trading fee you always pay, and Pairlens adds nothing to it. The terminal is free.`,
})
