// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A workbook: a page in front that says what it is, and a sheet per table with
 * real numbers, real days and a chart beside them.
 */
import { chartXml, letterOf } from './chart-xml'
import { HEAT, INK, QUIET, RULE, WASH, formatOfColumn, stored } from './table'
import { NS, Package, emuOf, esc, pictureXml } from './xml'
import type { DataTable } from './table'
import type { Picture, Rel } from './xml'

export type FrontLine = {
  text: string
  /** `title` once, `head` above a few of them, `quiet` for the small print. */
  as?: 'title' | 'head' | 'quiet'
  /** A page, or the sheet at that place. */
  link?: string
  sheet?: number
}

export type Workbook = {
  title: string
  at: Date
  /** The page in front, with the name of its tab. */
  front?: { name: string; lines: ReadonlyArray<FrontLine>; logo?: Picture }
  /** On every page of paper, beside its number. */
  foot?: string
  tables: ReadonlyArray<DataTable>
}

// ── Names ────────────────────────────────────────────────────────────

const MOST_LETTERS = 31

/** A tab takes 31 letters, none of these, and no name twice. */
export function sheetNames(titles: ReadonlyArray<string>): Array<string> {
  const taken = new Set<string>()
  return titles.map((title, i) => {
    const clean =
      title
        .replace(/[[\]:*?/\\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^'+|'+$/g, '') || `${i + 1}`
    const cut = (to: number) => {
      if (clean.length <= to) return clean
      const words = clean.slice(0, to)
      const space = words.lastIndexOf(' ')
      return (space > to / 2 ? words.slice(0, space) : words).trim()
    }
    let name = cut(MOST_LETTERS)
    for (let n = 2; taken.has(name.toLowerCase()); n++)
      name = `${cut(MOST_LETTERS - 4)} ${n}`
    taken.add(name.toLowerCase())
    return name
  })
}

// ── How cells look ───────────────────────────────────────────────────

/** Every look a cell can have, in the order the file counts them. */
class Looks {
  private readonly formats: Array<string> = []
  /** The first ones are fixed: the ones of LOOK. */
  private readonly cells: Array<string> = []

  of(format: string, wrap = false): number {
    const key = `${format}\n${wrap}`
    const known = this.cells.indexOf(key)
    if (known !== -1) return known + FIXED
    this.cells.push(key)
    return this.cells.length - 1 + FIXED
  }

  xml(): string {
    const id = (format: string) => {
      if (format === 'General') return 0
      if (!this.formats.includes(format)) this.formats.push(format)
      return this.formats.indexOf(format) + 164
    }
    const own = this.cells.map((key) => {
      const [format, wrap] = key.split('\n')
      return `<xf numFmtId="${id(format)}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"${wrap === 'true' ? ' wrapText="1"' : ''}/></xf>`
    })
    const font = (size: number, color: string, more = '') =>
      `<font>${more}<sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/><family val="2"/></font>`
    const fixed = (fontId: number, fillId = 0, borderId = 0, side = 'left') =>
      `<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${side}" vertical="${borderId ? 'center' : 'top'}" wrapText="1"/></xf>`
    return `<styleSheet xmlns="${NS.main}">${
      this.formats.length > 0
        ? `<numFmts count="${this.formats.length}">${this.formats.map((format, i) => `<numFmt numFmtId="${i + 164}" formatCode="${esc(format)}"/>`).join('')}</numFmts>`
        : ''
    }<fonts count="6">${font(11, INK)}${font(11, INK, '<b/>')}${font(20, INK, '<b/>')}${font(12, INK, '<b/>')}${font(10, QUIET)}${font(11, '005F8A', '<u/>')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${WASH}"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF${RULE}"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${FIXED + own.length}">${fixed(0)}${fixed(1, 2, 1)}${fixed(1, 2, 1, 'right')}${fixed(2)}${fixed(3)}${fixed(4)}${fixed(5)}${own.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  }
}
const FIXED = 7
const LOOK = {
  plain: 0,
  header: 1,
  figureHeader: 2,
  title: 3,
  head: 4,
  quiet: 5,
  link: 6,
}

// ── The sheets ───────────────────────────────────────────────────────

const text = (ref: string, value: string, look: number) =>
  `<c r="${ref}" s="${look}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`

const WIDEST = 60

/** Letters of Chinese, Japanese and Korean are as wide as two. */
export const lettersWide = (value: string): number =>
  [...value].reduce(
    (sum, letter) => sum + ((letter.codePointAt(0) ?? 0) >= 0x1100 ? 2 : 1),
    0,
  )

function widthsOf({ columns, rows }: DataTable): Array<number> {
  return columns.map(({ name, is }, i) => {
    const longest = rows.reduce((most, row) => {
      const value = row[i]
      return typeof value === 'string'
        ? Math.max(most, lettersWide(value))
        : most
    }, 0)
    const figure = is === 'text' ? 0 : is === 'time' ? 17 : 12
    return Math.min(
      WIDEST,
      Math.max(figure, longest + 2, Math.min(28, lettersWide(name) + 3)),
    )
  })
}

/** Red under zero, green above it, and white where nothing happened. */
function heatXml({ heat, columns, rows }: DataTable): string {
  if (!heat || rows.length === 0) return ''
  const { is } = columns[heat.from]
  const most = is === 'percent' ? heat.most / 100 : heat.most
  const at = (value: number) => `<cfvo type="num" val="${value}"/>`
  return `<conditionalFormatting sqref="${letterOf(heat.from)}2:${letterOf(heat.to)}${rows.length + 1}"><cfRule type="colorScale" priority="1"><colorScale>${at(-most)}${at(0)}${at(most)}<color rgb="FF${HEAT.down}"/><color rgb="FFFFFFFF"/><color rgb="FF${HEAT.up}"/></colorScale></cfRule></conditionalFormatting>`
}

const colsXml = (widths: ReadonlyArray<number>) =>
  `<cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`

/** Under a printed page. A `&` alone would be an order to Excel. */
const footXml = (foot: string | undefined): string =>
  foot
    ? `<headerFooter><oddFooter>${esc(`&L${foot.replace(/&/g, '&&')}&R&P / &N`)}</oddFooter></headerFooter>`
    : ''

function tableSheet(
  table: DataTable,
  looks: Looks,
  drawing: boolean,
  foot?: string,
): string {
  const { columns, rows } = table
  const widths = widthsOf(table)
  const styles = columns.map(({ is }, i) =>
    looks.of(formatOfColumn(table, i), is === 'text' && widths[i] >= WIDEST),
  )
  const head = columns
    .map(({ name, is }, i) =>
      text(
        `${letterOf(i)}1`,
        name,
        is === 'text' ? LOOK.header : LOOK.figureHeader,
      ),
    )
    .join('')
  // Excel does not make room for a second line by itself.
  const high = columns.some(({ name }, i) => lettersWide(name) > widths[i] - 1)
    ? 36
    : 22
  const body = rows
    .map((row, r) => {
      const cells = columns
        .map(({ is }, i) => {
          const value = stored(row[i] ?? null, is)
          const ref = `${letterOf(i)}${r + 2}`
          return value === null
            ? ''
            : typeof value === 'number'
              ? `<c r="${ref}" s="${styles[i]}"><v>${value}</v></c>`
              : text(ref, value, styles[i])
        })
        .join('')
      return `<row r="${r + 2}">${cells}</row>`
    })
    .join('')
  return `<worksheet xmlns="${NS.main}" xmlns:r="${NS.rel}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${letterOf(columns.length - 1)}${rows.length + 1}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${colsXml(widths)}<sheetData><row r="1" ht="${high}" customHeight="1">${head}</row>${body}</sheetData>${heatXml(table)}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/>${footXml(foot)}${drawing ? '<drawing r:id="rId1"/>' : ''}</worksheet>`
}

const FRONT_WIDTH = 96

function frontSheet(
  lines: ReadonlyArray<FrontLine>,
  names: ReadonlyArray<string>,
  /** What stands under the last line. */
  drawing?: string,
  foot?: string,
): { xml: string; rels: Array<Rel> } {
  const rels: Array<Rel> = []
  const links: Array<string> = []
  const rows = lines.map((line, i) => {
    const ref = `A${i + 1}`
    if (line.sheet !== undefined)
      links.push(
        `<hyperlink ref="${ref}" location="${esc(`'${names[line.sheet].replace(/'/g, "''")}'!A1`)}" display="${esc(line.text)}"/>`,
      )
    else if (line.link) {
      const id = `rId${rels.length + 1}`
      rels.push({ id, type: 'hyperlink', to: line.link, outside: true })
      links.push(`<hyperlink ref="${ref}" r:id="${id}"/>`)
    }
    const look =
      line.sheet !== undefined || line.link
        ? LOOK.link
        : LOOK[line.as ?? 'plain']
    // Excel does not grow a row for text that arrives already wrapped.
    const letters = line.as === 'title' ? FRONT_WIDTH * 0.55 : FRONT_WIDTH
    const high = line.as === 'title' ? 27 : 15.5
    const count = Math.max(1, Math.ceil(lettersWide(line.text) / letters))
    return `<row r="${i + 1}" ht="${count * high + (line.as === 'head' ? 8 : 0)}" customHeight="1">${line.text ? text(ref, line.text, look) : ''}</row>`
  })
  const logo = `rId${rels.length + 1}`
  if (drawing) rels.push({ id: logo, type: 'drawing', to: drawing })
  return {
    rels,
    xml: `<worksheet xmlns="${NS.main}" xmlns:r="${NS.rel}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>${colsXml([FRONT_WIDTH])}<sheetData>${rows.join('')}</sheetData>${links.length > 0 ? `<hyperlinks>${links.join('')}</hyperlinks>` : ''}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup fitToHeight="0"/>${footXml(foot)}${drawing ? `<drawing r:id="${logo}"/>` : ''}</worksheet>`,
  }
}

/** The logo, on a row of its own. */
function logoXml(logo: Picture, row: number): string {
  const { cx, cy } = emuOf(logo)
  return `<xdr:wsDr xmlns:xdr="${NS.sheet}" xmlns:a="${NS.drawing}"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>38100</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo" descr="${esc(logo.says)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>${pictureXml(logo, 'rId1', 'xdr')}</xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`
}

/** Beside the table, from the second row, as large as a chart is read. */
function drawingXml(table: DataTable, id: number): string {
  const from = table.columns.length + 1
  const high =
    table.chart?.kind === 'bars' ? Math.max(16, table.rows.length + 4) : 20
  return `<xdr:wsDr xmlns:xdr="${NS.sheet}" xmlns:a="${NS.drawing}"><xdr:twoCellAnchor><xdr:from><xdr:col>${from}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${from + 11}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${1 + high}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id + 1}" name="Chart ${id}" descr="${esc(table.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS.chart}"><c:chart xmlns:c="${NS.chart}" xmlns:r="${NS.rel}" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`
}

export function xlsxOf({
  title,
  at,
  front,
  foot,
  tables,
}: Workbook): Uint8Array {
  const file = new Package()
  const looks = new Looks()
  const all = sheetNames([
    ...(front ? [front.name] : []),
    ...tables.map((table) => table.title),
  ])
  const names = front ? all.slice(1) : all
  const rels: Array<Rel> = []
  const add = (xml: string, sheetRels: Array<Rel> = []) => {
    const n = rels.length + 1
    file.part(`xl/worksheets/sheet${n}.xml`, 'worksheet', xml, sheetRels)
    rels.push({
      id: `rId${n}`,
      type: 'worksheet',
      to: `worksheets/sheet${n}.xml`,
    })
  }
  if (front) {
    const { lines, logo } = front
    const drawing = logo && '../drawings/front.xml'
    const { xml, rels: links } = frontSheet(lines, names, drawing, foot)
    add(xml, links)
    if (logo) {
      file.bytes('xl/media/logo.png', logo.png)
      file.part(
        'xl/drawings/front.xml',
        'drawing',
        logoXml(logo, lines.length + 1),
        [{ id: 'rId1', type: 'image', to: '../media/logo.png' }],
      )
    }
  }
  let drawings = 0
  tables.forEach((table, i) => {
    const { chart } = table
    if (!chart) return add(tableSheet(table, looks, false, foot))
    const n = ++drawings
    add(tableSheet(table, looks, true, foot), [
      { id: 'rId1', type: 'drawing', to: `../drawings/drawing${n}.xml` },
    ])
    file.part(`xl/drawings/drawing${n}.xml`, 'drawing', drawingXml(table, n), [
      { id: 'rId1', type: 'chart', to: `../charts/chart${n}.xml` },
    ])
    file.part(
      `xl/charts/chart${n}.xml`,
      'chart',
      chartXml({ table, chart, sheet: names[i] }),
    )
  })
  const sheets = all
    .map(
      (name, i) =>
        `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join('')
  file.part('xl/styles.xml', 'bookStyles', looks.xml())
  file.part(
    'xl/workbook.xml',
    'book',
    `<workbook xmlns="${NS.main}" xmlns:r="${NS.rel}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets}</sheets></workbook>`,
    [
      ...rels,
      { id: `rId${rels.length + 1}`, type: 'styles', to: 'styles.xml' },
    ],
  )
  file.about(title, at)
  file.rels('', [
    { id: 'rId1', type: 'officeDocument', to: 'xl/workbook.xml' },
    { id: 'rId2', type: 'core', to: 'docProps/core.xml' },
  ])
  return file.zip()
}
