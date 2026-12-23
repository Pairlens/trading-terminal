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
    why: 'For yourself or for a fund, for as long as you like. There is no fee anywhere in the license.',
    hue: 'green',
  },
  {
    thing: 'use it across a whole company',
    answer: 'Yes.',
    why: 'Internal use is allowed by name. No license fee, no seat count and no call with us, at any company size.',
    hue: 'cyan',
  },
  {
    thing: 'change the code',
    answer: 'Yes.',
    why: 'Every line is public. Take it apart, change what you want and run your own build.',
    hue: 'magenta',
  },
  {
    thing: 'host it myself',
    answer: 'Yes.',
    why: 'Self-hosting is a permitted use, and it costs the same as everything else here.',
    hue: 'gold',
  },
  {
    thing: 'teach or do research with it',
    answer: 'Yes.',
    why: 'Classes, papers and courses are all fine.',
    hue: 'iris',
  },
  {
    thing: 'sell services around it',
    answer: 'Yes.',
    why: 'Setup, support and training. What you charge for your own work is yours.',
    hue: 'green',
  },
  {
    thing: 'put the charts in my product',
    answer: 'Yes.',
    why: 'The charting engine is a project of its own under MIT. Commercial use is included today, with no two-year wait.',
    hue: 'cyan',
  },
  {
    thing: 'sell a copy of it',
    answer: 'In two years.',
    why: 'This is the one thing it rules out: a commercial product or service that stands in for Pairlens. Each release drops the rule on its second birthday.',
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
    title: 'Use it for anything but competing with it.',
    body: 'Trade with it, deploy it across a fund, modify it, self-host it, teach with it, research with it, and sell services around it. The one excluded purpose is a commercial product or service that substitutes for Pairlens.',
    cite: '“Permitted Purpose” covers any purpose other than providing a competing product or service.',
    hue: 'green',
  },
  {
    title: 'It costs nothing, at any company size.',
    body: 'No tiers, no seat counts, no paid features hidden in the code. The AI assistant runs on your own AI account, so there is no inference to buy from us either.',
    cite: 'No fee provision exists in the license at all.',
    hue: 'gold',
  },
  {
    title: 'Every release becomes Apache 2.0 after two years.',
    body: 'An irrevocable grant, already written into the text. If Pairlens is acquired, abandoned or changes direction, the code you depend on is permanently free and forkable.',
    cite: '“Future License”: Apache 2.0, effective on the second anniversary of the release.',
    hue: 'cyan',
  },
  {
    title: 'We cannot use patents against you.',
    body: 'The FSL grants a patent license for your permitted use today, and the Apache 2.0 conversion carries the patent grant that large institutions already trust.',
    cite: 'Patent license granted under both the FSL and the Apache 2.0 future license.',
    hue: 'magenta',
  },
]

export const FAQ: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: 'Is Pairlens free?',
    answer:
      'Yes. The terminal costs nothing, for individuals and companies alike. There are no license tiers, no seat counts, and no paid features hidden in the code. The AI assistant runs on an AI account you already have, so there is no inference to buy from us either.',
  },
  {
    question: 'Is Pairlens open source?',
    answer:
      "The precise term is source-available, sometimes called Fair Source. All the code is public on GitHub and you can use, modify, and self-host it freely. The one restriction (no competing commercial resale) means it doesn't meet the strict open-source definition for its first two years. After that, each release converts to Apache 2.0, which is full open source by any definition.",
  },
  {
    question: 'Why not just use MIT for everything?',
    answer:
      "Our whole point is to be the free, transparent alternative to the big trading platforms. Under MIT, any of them could take the code, wrap it in their branding, and sell it back to you as a closed product, using our own work to outspend us. The FSL blocks exactly that move and nothing else. We don't need protection from you, we need it from them.",
  },
  {
    question: 'Can my company or fund use Pairlens internally?',
    answer:
      'Yes, expressly. The FSL names internal use and access as a permitted purpose, so deploying Pairlens across a trading desk, a fund, or an entire company needs no license fee and no negotiation. Combined with the patent grants, that tends to make compliance review short.',
  },
  {
    question: 'What does the two-year conversion actually guarantee me?',
    answer:
      "The license includes an irrevocable grant: two years after a release ships, that release is licensed to you under Apache 2.0. It isn't a promise we might keep, it's already in the license text. If Pairlens the project ever disappears, gets acquired, or changes direction, every release older than two years is permanently free and forkable.",
  },
  {
    question: 'What license is the charting engine under?',
    answer:
      'Fast Financial Charts, our WebGL2 charting engine, lives in its own repository under plain MIT, commercial use included, no two-year wait. Use it in any app today.',
  },
]
