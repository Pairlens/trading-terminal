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
  const amount = factsOf(id).key?.fields.length === 3 ? 'three' : 'two'
  return {
    question: 'How do I connect my account?',
    answer: 'Add an API key.',
    steps: [
      {
        title: `Create a key on ${name}`,
        text: `In ${place}, create a key that can ${permission}. ${id === 'alpaca-market-connector' ? 'Try the practice account first.' : 'Leave withdrawals off. Pairlens never needs them.'}`,
      },
      {
        title: 'Paste the key in Accounts',
        text: `Fill in the ${amount} fields for ${fieldsOf(id)}. ${practice ? 'Choose a live or practice account and give it a name.' : 'Give your account a name.'}`,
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

/** Hyperliquid has no API keys. An address of its own trades for the account. */
export const apiWallet = ({
  name,
  photo,
  guide,
}: Pick<Parameters<typeof oneKey>[0], 'name' | 'photo' | 'guide'>): Steps => ({
  question: 'How do I connect my account?',
  answer: 'Add an API wallet.',
  steps: [
    {
      title: `Make an API wallet on ${name}`,
      text: `Open the API page there, give it a name and approve it with your wallet. ${name} shows you its private key once. It can trade for you and cannot withdraw.`,
    },
    {
      title: 'Paste it in Accounts',
      text: 'Fill in the address of your account and the private key of the API wallet. Choose a live or practice account and give it a name.',
    },
    {
      title: 'Trade from the chart',
      text: `Your balance loads and the order ticket opens. Remove the API wallet whenever you like, here or on ${name}.`,
    },
  ],
  photo,
  guide,
})

export const onlyThem = (
  name: string,
  on: Promises['on'],
  answer = `Orders go to ${name}.`,
): Promises => ({
  question: 'Where do my orders go?',
  answer,
  on,
  facts: [
    {
      name: 'Direct connection',
      text: `Your device connects directly to ${name} for prices and orders.`,
    },
    {
      name: 'Local key storage',
      text: 'Pairlens stores your key in your computer’s keychain or an encrypted vault in your browser.',
    },
    {
      name: 'No Pairlens commission',
      text: `Your usual trading fees on ${name} still apply.`,
    },
  ],
})

export const noFee = (name: string): Question => ({
  question: `Does Pairlens take a fee on my ${name} trades?`,
  answer: `No. You pay ${name} the trading fee you always pay, and Pairlens adds nothing to it. The terminal is free.`,
})
