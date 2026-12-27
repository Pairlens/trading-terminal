// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The files are opened by programs we don't have here. What makes one of them
 * say "this file is damaged" is checked on the parts themselves.
 */
import { describe, expect, test } from 'bun:test'
import { strFromU8, unzipSync } from 'fflate'

import { csvOf } from '../csv'
import { docxOf } from '../docx'
import { formatOf, heatOf, serial, stored, writtenAs } from '../table'
import { sheetNames, xlsxOf } from '../xlsx'
import type { DataTable } from '../table'

const AT = new Date(Date.UTC(2026, 11, 26, 9, 30))
const DAY = 86_400_000
const CHRISTMAS = Date.UTC(2026, 11, 25)

/** Not a picture anybody could look at, but the files only carry it. */
const LOGO = {
  png: new Uint8Array([137, 80, 78, 71]),
  wide: 74,
  high: 8.6,
  says: 'Pairlens',
}

const sales: DataTable = {
  title: 'Sales & <profit>',
  columns: [
    { name: 'Day', is: 'day' },
    { name: 'Price', is: 'price' },
    { name: 'Change', is: 'percent' },
    { name: 'Note', is: 'text' },
  ],
  rows: [
    [CHRISTMAS, 0.1 + 0.2, -2.5, 'It said "up", & meant <down>'],
    [CHRISTMAS + DAY, 46_000, 12, '=HYPERLINK("https://bad.example","win")'],
    [CHRISTMAS + 2 * DAY, null, null, null],
  ],
  chart: { kind: 'line', along: 0, series: [{ column: 1 }] },
}

/** Every part of a file, each of them XML that a program can read. */
function partsOf(file: Uint8Array): Record<string, string> {
  const parts = Object.fromEntries(
    Object.entries(unzipSync(file))
      .filter(([name]) => /\.(xml|rels)$/.test(name))
      .map(([name, bytes]) => [name, strFromU8(bytes)]),
  )
  for (const [name, xml] of Object.entries(parts)) {
    // What is left once every tag and every entity is taken out.
    const rest = xml.replace(/<[^<>]*>/g, '').replace(/&(?:#\d+|\w+);/g, '')
    expect([name, /[<>&]/.test(rest)]).toEqual([name, false])
    const open: Array<string> = []
    for (const [, close, tag, alone] of xml.matchAll(
      /<(\/?)([\w:]+)[^<>]*?(\/?)>/g,
    )) {
      if (close) expect([name, open.pop()]).toEqual([name, tag])
      else if (!alone) open.push(tag)
    }
    expect([name, open]).toEqual([name, []])
  }
  return parts
}

/** A part that is named but not there is what "damaged" means. */
function expectWhole(file: Uint8Array): void {
  const names = Object.keys(unzipSync(file))
  const parts = partsOf(file)
  for (const [name, xml] of Object.entries(parts)) {
    if (!name.endsWith('.rels')) continue
    const folder = name.replace(/_rels\/[^/]*$/, '')
    for (const [tag] of xml.matchAll(/<Relationship [^>]*>/g)) {
      if (tag.includes('TargetMode="External"')) continue
      const to = /Target="([^"]*)"/.exec(tag)![1]
      expect(names).toContain(
        new URL(to, `https://file/${folder}`).pathname.slice(1),
      )
    }
  }
  for (const [, at] of parts['[Content_Types].xml'].matchAll(
    /PartName="\/([^"]*)"/g,
  ))
    expect(names).toContain(at)
}

describe('a CSV file', () => {
  const lines = csvOf(sales).split('\r\n')

  test('says that it is written in every alphabet', () => {
    expect(lines[0]).toBe('\ufeffDay,Price,Change (%),Note')
  })

  test('has days a sheet reads, and no digits nobody measured', () => {
    expect(lines[1]).toBe(
      '2026-12-25,0.3,-2.5,"It said ""up"", & meant <down>"',
    )
    expect(lines[3]).toBe('2026-12-27,,,')
  })

  test('has no formula of a stranger in it', () => {
    expect(lines[2]).toContain(`"'=HYPERLINK(`)
    for (const start of ['=', '+', '-', '@', '\t']) {
      const columns = [{ name: 'a', is: 'text' as const }]
      expect(csvOf({ title: '', columns, rows: [[`${start}1`]] })).toContain(
        `'${start}1`,
      )
    }
  })
})

describe('how figures are kept and shown', () => {
  test('a day is counted from 1900, and a percent is a part of one', () => {
    expect(serial(0)).toBe(25_569)
    expect(stored(CHRISTMAS + DAY / 2, 'time')).toBe(46_381.5)
    expect(stored(12.5, 'percent')).toBe(0.125)
    expect(stored(Number.NaN, 'number')).toBeNull()
    expect(stored('n/a', 'price')).toBe('n/a')
  })

  test('a column has the decimals its smallest figure needs', () => {
    expect(formatOf('price', [46_000, 1.5])).toBe('#,##0.00')
    expect(formatOf('price', [0.00001234])).toBe('#,##0.00000000')
    expect(formatOf('number', [12, 40])).toBe('#,##0')
    expect(formatOf('percent', [0.04, -0.12])).toBe('+0.00%;-0.00%;0.00%')
    expect(formatOf('percent', [12, 0.4])).toBe('+0.0%;-0.0%;0.0%')
  })

  test('on our own screen they are written the way the language does', () => {
    expect(writtenAs('price', [46_000.5], 'de')(46_000.5)).toBe('46.000,50')
    expect(writtenAs('percent', [12, -3], 'en')(12)).toBe('+12.0%')
    expect(writtenAs('percent', [12, 0], 'en')(0)).toBe('0.0%')
    expect(writtenAs('price', [], 'en')(null)).toBe('')
  })

  test('a map goes from white to its colour', () => {
    expect(heatOf(0, 10)).toBe('FFFFFF')
    expect(heatOf(40, 10)).toBe('8FD0AE')
    expect(heatOf(-10, 10)).toBe('EDA3A5')
  })
})

describe('a workbook', () => {
  const file = xlsxOf({
    title: 'NVDA & "others"',
    at: AT,
    front: {
      name: 'Report',
      lines: [
        { text: 'NVDA', as: 'title' },
        { text: 'Sales', sheet: 0 },
        { text: 'A page', link: 'https://sec.example/a?b=1&c="2"' },
      ],
      logo: LOGO,
    },
    foot: 'NVDA & 5 others',
    tables: [sales, { ...sales, chart: undefined }],
  })
  const parts = partsOf(file)
  const sheet = parts['xl/worksheets/sheet2.xml']

  test('is whole', () => {
    expectWhole(file)
  })

  test('keeps figures as figures', () => {
    expect(sheet).toContain('<v>46381</v>')
    expect(sheet).toContain('<v>-0.025</v>')
    expect(sheet).toContain('<v>46000</v>')
  })

  test('keeps the words of a stranger as words', () => {
    expect(sheet).not.toMatch(/<f[ >]/)
    expect(sheet).toContain('=HYPERLINK(')
  })

  test('gives every tab a name that Excel takes', () => {
    const names = sheetNames([
      'Sales: this year / last [all]',
      'A very long title that no tab of any workbook has room for',
      'A very long title that no tab of any program has room for',
      "'Quoted'",
      '???',
      'sales',
      'Sales',
    ])
    expect(names).toEqual([
      'Sales this year last all',
      'A very long title that no tab',
      'A very long title that no 2',
      'Quoted',
      '5',
      'sales',
      'Sales 2',
    ])
    for (const name of names) expect(name.length).toBeLessThanOrEqual(31)
  })

  test('a sign in the title is no order to the printer', () => {
    // `& 5` would be a size of letters.
    for (const n of [1, 2, 3])
      expect(parts[`xl/worksheets/sheet${n}.xml`]).toContain(
        '<oddFooter>&amp;LNVDA &amp;&amp; 5 others&amp;R&amp;P / &amp;N</oddFooter>',
      )
  })

  test('the logo stands under the last line in front', () => {
    expect(parts['xl/worksheets/sheet1.xml']).toMatch(
      /<drawing r:id="rId2"\/><\/worksheet>$/,
    )
    expect(parts['xl/drawings/front.xml']).toContain('<xdr:row>4</xdr:row>')
  })

  test('says what made it, and nothing about who uses it', () => {
    const core = parts['docProps/core.xml']
    expect(core).toContain('Pairlens</dc:creator>')
    expect(core).toContain('2026-12-26T09:30:00')
  })
})

describe('a document', () => {
  const file = docxOf({
    title: 'It earns more',
    at: AT,
    language: 'en',
    paper: 'a4',
    foot: { logo: LOGO, text: 'It earns more & more' },
    parts: [
      { is: 'title', text: 'It earns & <more>\u0007' },
      {
        is: 'text',
        text: [
          { text: 'As it says', bold: true },
          { text: '1', to: 'page-1', raised: true },
          { text: ' here', link: 'https://sec.example/a?b=1&c=2' },
        ],
      },
      { is: 'chart', table: sales },
      {
        is: 'table',
        head: ['a', 'b'],
        rows: [[{ text: '1' }, { text: '2', fill: 'FFFFFF' }]],
      },
      { is: 'box', lines: ['Careful with this', 'It owes a lot'] },
      { is: 'bullet', text: 'One' },
      { is: 'source', text: 'A filing', mark: 'page-1' },
    ],
  })
  const body = partsOf(file)['word/document.xml']

  test('is whole', () => {
    expectWhole(file)
  })

  test('every page ends with the logo, the title and its number', () => {
    const foot = partsOf(file)['word/footer1.xml']
    expect(foot).toContain('r:embed="rId1"')
    expect(foot).toContain('It earns more &amp; more')
    expect(foot).toContain(' PAGE ')
  })

  test('has no letter that XML forbids', () => {
    expect(body).toContain('It earns &amp; &lt;more&gt;<')
  })

  test('a small number leads to the page it stands for', () => {
    expect(body).toContain('w:anchor="page-1"')
    expect(body).toContain('w:name="page-1"')
  })

  test('its chart carries its own figures, to be changed in Word', () => {
    const all = unzipSync(file)
    const book = Object.keys(all).find((name) => name.endsWith('.xlsx'))!
    expectWhole(all[book])
    expect(partsOf(all[book])['xl/worksheets/sheet1.xml']).toContain(
      '<v>46000</v>',
    )
  })
})
