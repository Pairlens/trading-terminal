// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a component writes when nothing runs in the browser, which is how Astro
 * ships all of them and what a screen reader meets first. */
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import * as ds from '../index.ts'
import { button, chip, fieldAt, ground } from '../classes.ts'
import type { ReactElement } from 'react'

const html = (element: ReactElement) => renderToStaticMarkup(element)

test('a question and its answer are one heading', () => {
  expect(
    html(<ds.Answer question="What is the catch?">No catch.</ds.Answer>),
  ).toBe(
    '<h2 class="pds-heading"><span class="pds-bubble">What is the catch?</span> <span class="pds-answer">No catch.</span></h2>',
  )
})

test('when we ask, the question is the big text and there is no bubble', () => {
  const out = html(<ds.Answer as="h1">Where do you live?</ds.Answer>)
  expect(out).toStartWith('<h1')
  expect(out).not.toContain('pds-bubble')
})

test('a button with an address is a link, and one without never submits', () => {
  expect(html(<ds.Button href="/x">Go</ds.Button>)).toBe(
    '<a class="pds-button" href="/x">Go</a>',
  )
  expect(html(<ds.Button>Go</ds.Button>)).toContain('type="button"')
})

test('a round button always says what it does', () => {
  expect(
    html(
      <ds.RoundButton label="Close the clip">
        <ds.CloseIcon />
      </ds.RoundButton>,
    ),
  ).toMatch(/aria-label="Close the clip".*aria-hidden="true"/)
})

test('chips are radios, so arrow keys work with no script', () => {
  const out = html(
    <ds.ChipGroup
      label="Asset classes"
      name="asset"
      defaultValue="b"
      options={[
        { value: 'a', label: 'Spot', hue: 'asset-spot' },
        { value: 'b', label: 'Perps', hue: 'asset-perp' },
      ]}
    />,
  )
  expect(out).toContain('role="radiogroup" aria-label="Asset classes"')
  expect(out.match(/type="radio"/g)).toHaveLength(2)
  expect(out).toMatch(/checked="" value="b"|value="b" checked=""/)
})

test('a switch is a checkbox that says it is a switch, inside its own label', () => {
  const out = html(<ds.Switch label="Crypto" note="14 exchanges" hue="gold" />)
  expect(out).toStartWith('<label class="pds-switch pds-gold">')
  expect(out).toContain('type="checkbox" role="switch"')
})

test('the first question is open and the rest are not', () => {
  const out = html(
    <ds.Faq
      items={[
        { question: 'One?', answer: 'Yes.' },
        { question: 'Two?', answer: 'No.' },
      ]}
    />,
  )
  expect(out.match(/<details/g)).toHaveLength(2)
  expect(out.match(/open=""/g)).toHaveLength(1)
  expect(out).toContain('<h3 class="pds-faq-question">One?</h3>')
})

test('a tile that can be pressed has no heading inside the button', () => {
  expect(
    html(<ds.Tile title="Funding alert" onClick={() => {}} />),
  ).not.toMatch(/<h\d/)
  expect(html(<ds.Tile title="Funding alert" />)).toContain('<h3')
})

test('every column says whether it is open and what it opens', () => {
  const out = html(
    <ds.AssetColumns
      columns={[
        { asset: 'spot', name: 'Spot', text: 'Fourteen exchanges.' },
        { asset: 'nft', name: 'NFTs', text: 'Six chains.' },
      ]}
    />,
  )
  expect(out).toContain('aria-expanded="true"')
  expect(out).toContain('aria-expanded="false"')
  for (const [, id] of out.matchAll(/aria-controls="([^"]+)"/g)) {
    expect(out).toContain(`id="${id}"`)
  }
})

test('without a star count the header shows none', () => {
  const header = (stars?: number) =>
    html(
      <ds.SiteHeader
        logo={null}
        links={[
          { label: 'Docs', href: '/docs', current: true, hue: 'cyan' },
          { label: 'GitHub', href: 'https://github.com' },
        ]}
        github={{ href: 'https://github.com', stars }}
      />,
    )
  expect(header()).not.toContain('pds-stars')
  expect(header(1234)).toContain('1,234')
  // Night falls out of the star, so without one the link stays as it is.
  expect(header(1234)).toContain('pds-night')
  expect(header()).not.toContain('pds-night')
  expect(header()).toContain('aria-current="page"')
  expect(header()).toContain('<a class="pds-header-name pds-cyan" href="/docs"')
})

describe('a name of the top bar that opens a panel', () => {
  const out = html(
    <ds.SiteHeader
      logo={null}
      links={[
        {
          label: 'What it does',
          pages: [
            { label: 'Your AI', href: '/ai', hue: 'iris', text: 'Ask it.' },
            {
              label: 'Shell',
              href: '/shell',
              text: 'No window.',
              current: true,
              picture: <img alt="" src="/shell.webp" />,
            },
          ],
          more: [{ label: 'Download', href: '/install' }],
        },
        { label: 'Docs', href: '/docs' },
      ]}
    />,
  )
  const [bar, sheet] = out.split('pds-menu-sheet')

  test('it is a button that says what it opens, and that it is shut', () => {
    expect(bar).toContain(
      'aria-expanded="false" aria-controls="pds-drop-what-it-does"',
    )
    expect(bar).toContain('<div id="pds-drop-what-it-does"')
  })

  test('it stands out while one of its pages is open', () => {
    expect(bar).toContain('data-current=""')
    expect(bar).toMatch(/href="\/shell" aria-current="page"/)
  })

  test('a page without a colour is on ink, and its picture stays silent', () => {
    expect(bar).toContain('class="pds-tile pds-iris" href="/ai"')
    expect(bar).toContain('class="pds-tile pds-tile-ink" href="/shell"')
    expect(bar).toContain('class="pds-tile-picture" aria-hidden="true"')
  })

  test('on a phone every page is in the menu, under the same name', () => {
    expect(sheet).toContain('>What it does</span>')
    for (const href of ['/ai', '/shell', '/docs'])
      expect(sheet).toContain(`href="${href}"`)
    // The pictures and the plain links are only in the panel.
    expect(sheet).not.toContain('<img')
    expect(sheet).not.toContain('/install')
  })
})

test('the legal text comes out word for word', () => {
  const body = ['First paragraph.', 'Second & last.']
  const out = html(
    <ds.LegalFooter
      heading="Risk disclosure"
      body={body}
      links={[{ label: 'Privacy Policy', href: '/privacy' }]}
    />,
  )
  expect(out).toContain('<p>First paragraph.</p><p>Second &amp; last.</p>')
  expect(out).toContain('href="/privacy"')
})

test('class recipes', () => {
  expect(ground('iris', 'band')).toBe('pds-field pds-iris pds-band')
  expect(ground('page')).toBe('pds-ground')
  expect(button()).toBe('pds-button')
  expect(button({ variant: 'buy', size: 'large' })).toBe(
    'pds-button pds-button-buy pds-button-large',
  )
  expect(chip({ hue: 'asset-dex', filled: true })).toBe(
    'pds-chip pds-chip-filled pds-asset-dex',
  )
})

test('in the terminal no field is green', () => {
  const handedOut = Array.from({ length: 12 }, (_, i) =>
    fieldAt(i, { money: true }),
  )
  expect(handedOut).not.toContain('green')
})

test('the logo is silent, because the link around it says the name', () => {
  expect(html(<ds.Logo />)).toContain('aria-hidden="true"')
  const named = html(<ds.Logo label="Pairlens" />)
  expect(named).toContain('role="img" aria-label="Pairlens"')
  expect(named).not.toContain('aria-hidden')
})

test('the shades come down by themselves only where nobody is trading', () => {
  expect(html(<ds.Logo open />)).toMatch(/data-peek="near" data-open=""/)
  const rail = html(<ds.Logo glasses peek="rest" asset="perp" />)
  expect(rail).toContain('data-peek="rest"')
  expect(rail).not.toContain('data-open')
  expect(rail).toContain('--logo-price:var(--asset-perp)')
})

test('with NFTs, which have no hue, the price takes the colour of the frame', () => {
  expect(html(<ds.Logo asset="nft" />)).not.toContain('--logo-price')
})

test('two logos on one page do not cut each other out', () => {
  const out = html(
    <>
      <ds.Logo />
      <ds.Logo glasses />
    </>,
  )
  const ids = Array.from(out.matchAll(/<mask id="([^"]+)"/g), ([, id]) => id)
  expect(new Set(ids).size).toBe(4)
  for (const id of ids) expect(out).toContain(`url(#${id})`)
})
