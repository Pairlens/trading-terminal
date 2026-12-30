// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The questions at the end of /connectors. Search engines get the same words.

export const FAQ: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: 'Is it ready for real money?',
    answer:
      'We run it in production in Pairlens, with thousands of automated tests and a nightly check that reads prices from real exchanges. Like any other software, it can still have bugs. So start on paper, then move to very small amounts. Never ship a tool or a product built on it, for yourself or for others, before it has passed a full acceptance test of all your requirements. You use the library at your own risk. It is offered as is, without warranties of any kind, and to the fullest extent the law permits its authors and contributors accept no liability for any loss or damage.',
  },
  {
    question: 'Can I use it from Python?',
    answer:
      'No. It is made for TypeScript and JavaScript, with types for every price, order and error, and it is only that. It runs in Node, Bun, Deno and web pages, so a small program of your own can hand its prices to whatever else you run.',
  },
  {
    question: 'Where do my API keys go?',
    answer:
      'Nowhere. The library signs each request inside your program and sends the signature. Your secret is in no message, no error and no address. There is no server of ours, no account to open and no tracking in the package. Give a key the right to trade and never the right to withdraw.',
  },
  {
    question: 'Can an order go out twice?',
    answer:
      'Not because of the library. It asks again for prices and balances, and never for an order. When the line goes dead in the middle of one, it looks for your order by the id you gave it. Then it tells you: accepted, refused, or unknown when the exchange could not be asked either.',
  },
  {
    question: 'Can an exchange pay me for the orders I bring?',
    answer:
      'Yes, where it has a program for that. 11 of the 17 let an order carry a code: join, and set yours with the option broker. It is off until you do, and there is no code of ours to fall back on. Most share a fee with you that people pay anyway. At Hyperliquid and Polymarket your fee comes on top, so tell people before their first order. How each one wants its code comes from its own documentation, and tests hold what leaves. Before you count on the money, place a very small order and check with the exchange that it was counted as yours.',
  },
  {
    question: 'What if I ask too often?',
    answer:
      'It knows what each exchange allows and waits its turn. The same question asked twice at the same moment goes out once. If the exchange still says it was too much, the error is of the kind busy, and says when to try again if the exchange did.',
  },
  {
    question: 'Does it work where I live?',
    answer:
      "Tell it where you are, with { region: 'ES' } for Spain, and it asks the company that serves you: OKX, ByBit and Upbit have more than one. An exchange that is closed to your country answers with an error that says so. Whether you may trade there is between you and the exchange.",
  },
  {
    question: 'Can I use it in something I sell?',
    answer:
      'Yes. The license is MIT, so commercial use is included. Keep the license text with your copy. Each exchange has rules of its own for its prices and its API, so read those too.',
  },
  {
    question: 'My exchange is missing. Can I add it?',
    answer:
      'Yes, and most of the work is reading its documentation. An exchange is one file for its prices and one for its accounts, and both only say how its messages are spelled. Connections, order books and repairs are written once, for all of them. The guide is on GitHub, under docs.',
  },
]
