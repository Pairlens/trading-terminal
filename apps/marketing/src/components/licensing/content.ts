// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Copy for /licensing. Shared between the page (structured data) and its
// sections. Wording is deliberate: Pairlens is "source-available" until a
// release converts, never "open source".
import type { Field } from '@pairlens/design-system/classes'

export const LICENSE_NAME = 'FSL-1.1-Apache-2.0'

/** The release the date slider follows from the day it shipped (UTC). */
export const EXAMPLE_RELEASE = {
  version: 'v0.9.0',
  shipped: Date.UTC(2026, 11, 22),
  opens: Date.UTC(2028, 11, 22),
} as const

export interface Permission {
  /** Finishes "Can I ...?". */
  thing: string
  answer: string
  why: string
  hue: Field
}

export const PERMISSIONS: ReadonlyArray<Permission> = [
  {
    thing: 'trade with it',
    answer: 'Yes.',
    why: 'Use Pairlens for your own trades or at a fund. Neither requires a license fee.',
    hue: 'green',
  },
  {
    thing: 'use it across a whole company',
    answer: 'Yes.',
    why: 'Your whole team can use Pairlens internally, with no limit on seats.',
    hue: 'cyan',
  },
  {
    thing: 'change the code',
    answer: 'Yes.',
    why: 'Read the source on GitHub, make changes and run your own build.',
    hue: 'magenta',
  },
  {
    thing: 'host it myself',
    answer: 'Yes.',
    why: 'You can run Pairlens on your own servers for yourself or your team.',
    hue: 'gold',
  },
  {
    thing: 'teach or do research with it',
    answer: 'Yes.',
    why: 'The license explicitly allows non-commercial education and research.',
    hue: 'iris',
  },
  {
    thing: 'sell services around it',
    answer: 'Yes.',
    why: 'You can charge for setup, training and support for people using Pairlens under the license.',
    hue: 'green',
  },
  {
    thing: 'put the charts in my product',
    answer: 'Yes.',
    why: 'The chart library has its own MIT license. You can use it in a commercial app today.',
    hue: 'cyan',
  },
  {
    thing: 'sell a copy of it',
    answer: 'In two years.',
    why: 'You can offer a competing commercial product under Apache 2.0 once the release you use is two years old.',
    hue: 'orange',
  },
]

export const CLAUSES: ReadonlyArray<{
  title: string
  body: string
  /** The marked line. */
  cite: string
  hue: Field
}> = [
  {
    title: 'You can use Pairlens at work.',
    body: 'Use it across your company, change the code or host it yourself. The FSL restricts offering a competing commercial product or service, including one with substantially similar features.',
    cite: 'Permitted Purpose',
    hue: 'green',
  },
  {
    title: 'Keep the license with copies you share.',
    body: 'If you share Pairlens or a modified version, include the terms or a link to them. Keep the copyright notices intact.',
    cite: 'Redistribution',
    hue: 'gold',
  },
  {
    title: 'Each release gets its own two-year clock.',
    body: 'Two years after a release ships, you can use it under Apache 2.0. Newer releases have their own dates.',
    cite: 'Grant of Future License',
    hue: 'cyan',
  },
  {
    title: 'The patent license has limits.',
    body: 'The FSL covers our patents only where needed for permitted use. That grant ends if you claim that Pairlens infringes or contributes to the infringement of a patent.',
    cite: 'Patents',
    hue: 'magenta',
  },
]

export const FAQ: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: 'Is Pairlens free?',
    answer:
      'Yes. Individuals and companies pay no license fees. Exchanges and AI providers may charge for their services.',
  },
  {
    question: 'Is Pairlens open source?',
    answer:
      'New releases are source-available. You can read the code on GitHub, change it and host it yourself. Each release becomes open source under Apache 2.0 after two years.',
  },
  {
    question: 'Why use the FSL for the terminal?',
    answer:
      'It lets us publish the code from day one while giving us two years of protection against commercial competitors reselling our work.',
  },
  {
    question: 'Can my company or fund use Pairlens internally?',
    answer:
      'Yes. Internal use is explicitly allowed, with no seat limits or separate agreement.',
  },
  {
    question: 'Do I have to wait two years to make changes?',
    answer:
      'No. You can modify the code today. After two years, you can also use that release under Apache 2.0, including in a competing product.',
  },
  {
    question: 'What license is the charting engine under?',
    answer:
      'Fast Financial Charts has a separate MIT license. You can use it in a commercial product right away.',
  },
]
