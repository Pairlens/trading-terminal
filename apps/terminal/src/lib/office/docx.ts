// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A Word document: headings that Word's own outline knows, charts and tables
 * that can be edited, and links that open.
 */
import { chartXml } from './chart-xml'
import { INK, QUIET, RULE, WASH } from './table'
import { NS, Package, emuOf, esc, pictureXml } from './xml'
import { sheetNames, xlsxOf } from './xlsx'
import type { DataTable } from './table'
import type { Picture, Rel } from './xml'

/** A few words that look the same. */
export type Words = {
  text: string
  bold?: boolean
  italic?: boolean
  color?: string
  /** A page. */
  link?: string
  /** A place in this document, by the name of its mark. */
  to?: string
  /** Small and raised, for the number of a source. */
  raised?: boolean
}
export type Line = string | ReadonlyArray<Words>

export type DocCell = {
  text: Line
  fill?: string
  align?: 'left' | 'center' | 'right'
}

export type DocPart =
  | {
      is:
        | 'over'
        | 'title'
        | 'lead'
        | 'quiet'
        | 'heading'
        /** What a chart counts, between its heading and the chart. */
        | 'aside'
        | 'subheading'
        | 'text'
        | 'quote'
        | 'bullet'
      text: Line
    }
  /** One of the numbered pages. `mark` is what the small numbers lead to. */
  | { is: 'source'; text: Line; mark: string }
  /** Something to notice, on a ground of its own. */
  | { is: 'box'; lines: ReadonlyArray<Line> }
  | { is: 'chart'; table: DataTable }
  | {
      is: 'table'
      head?: ReadonlyArray<string>
      rows: ReadonlyArray<ReadonlyArray<DocCell>>
      /** Shares of the width. All alike when there are none. */
      widths?: ReadonlyArray<number>
      /** Many narrow columns: smaller letters, less room. */
      dense?: boolean
    }

export type Doc = {
  title: string
  at: Date
  /** `en-US`, so that Word checks the spelling of the right language. */
  language: string
  paper: 'a4' | 'letter'
  parts: ReadonlyArray<DocPart>
  /** On every page, beside its number. */
  foot: { logo?: Picture; text: string }
}

/** Twentieths of a point, which is how Word measures. */
const PAPER = { a4: [11_906, 16_838], letter: [12_240, 15_840] } as const
const MARGIN = 1_247
const EMU_PER_TWIP = 635

const STYLE: Record<
  Exclude<DocPart['is'], 'box' | 'chart' | 'table'>,
  string
> = {
  over: 'Over',
  title: 'Title',
  lead: 'Lead',
  quiet: 'Quiet',
  heading: 'Heading1',
  aside: 'Aside',
  subheading: 'Heading2',
  text: 'BodyText',
  quote: 'Quote',
  bullet: 'ListBullet',
  source: 'Source',
}

class Writer {
  readonly rels: Array<Rel> = []
  readonly charts: Array<DataTable> = []
  private marks = 0

  constructor(private readonly width: number) {}

  rel(type: Rel['type'], to: string, outside?: boolean): string {
    const known = this.rels.find((rel) => rel.to === to)
    if (known) return known.id
    const id = `rId${this.rels.length + 1}`
    this.rels.push({ id, type, to, outside })
    return id
  }

  private run({ text, bold, italic, color, link, to, raised }: Words): string {
    const looks = [
      link ? '<w:rStyle w:val="Hyperlink"/>' : '',
      bold ? '<w:b/><w:bCs/>' : '',
      italic ? '<w:i/><w:iCs/>' : '',
      color ? `<w:color w:val="${color}"/>` : '',
      raised ? '<w:vertAlign w:val="superscript"/>' : '',
    ].join('')
    // A line that ends inside a text is a tag of its own in Word.
    const lines = text
      .split('\n')
      .map((line) => `<w:t xml:space="preserve">${esc(line)}</w:t>`)
      .join('<w:br/>')
    const xml = `<w:r>${looks ? `<w:rPr>${looks}</w:rPr>` : ''}${lines}</w:r>`
    if (link && /^https?:\/\//i.test(link))
      return `<w:hyperlink r:id="${this.rel('hyperlink', link, true)}">${xml}</w:hyperlink>`
    return to ? `<w:hyperlink w:anchor="${esc(to)}">${xml}</w:hyperlink>` : xml
  }

  private runs(line: Line): string {
    return (typeof line === 'string' ? [{ text: line }] : line)
      .map((words) => this.run(words))
      .join('')
  }

  paragraph(style: string, line: Line, more = '', mark?: string): string {
    const runs = this.runs(line)
    const inside = mark
      ? `<w:bookmarkStart w:id="${++this.marks}" w:name="${esc(mark)}"/>${runs}<w:bookmarkEnd w:id="${this.marks}"/>`
      : runs
    return `<w:p><w:pPr><w:pStyle w:val="${style}"/>${more}</w:pPr>${inside}</w:p>`
  }

  private cell(width: number, inside: string, fill?: string): string {
    return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${inside}</w:tc>`
  }

  private box(lines: ReadonlyArray<Line>): string {
    const inside = lines
      .map((line, i) => this.paragraph(i === 0 ? 'BoxHead' : 'BoxText', line))
      .join('')
    return `<w:tbl><w:tblPr><w:tblW w:w="${this.width}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="140" w:type="dxa"/><w:left w:w="200" w:type="dxa"/><w:bottom w:w="140" w:type="dxa"/><w:right w:w="200" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${this.width}"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${this.cell(this.width, inside, WASH)}</w:tr></w:tbl>${AFTER}`
  }

  private table({
    head,
    rows,
    widths,
    dense,
  }: Extract<DocPart, { is: 'table' }>): string {
    const count = Math.max(head?.length ?? 0, ...rows.map((row) => row.length))
    const shares = widths ?? Array.from({ length: count }, () => 1)
    const all = shares.reduce((sum, share) => sum + share, 0)
    const wide = shares.map((share) => Math.floor((share / all) * this.width))
    const line = dense ? 'CellSmall' : 'Cell'
    const side = dense ? 40 : 90
    const rule = `w:val="single" w:sz="4" w:space="0" w:color="${RULE}"`
    const row = (cells: ReadonlyArray<DocCell>, top: boolean) =>
      `<w:tr><w:trPr><w:cantSplit/>${top ? '<w:tblHeader/>' : ''}</w:trPr>${wide
        .map((width, i) => {
          const { text = '', align, fill } = cells.at(i) ?? { text: '' }
          return this.cell(
            width,
            this.paragraph(
              top ? (dense ? 'CellHeadSmall' : 'CellHead') : line,
              text,
              align && align !== 'left' ? `<w:jc w:val="${align}"/>` : '',
            ),
            fill,
          )
        })
        .join('')}</w:tr>`
    // The head stands where its column does.
    const headCells = head?.map((text, i) => ({
      text,
      align: rows.at(0)?.at(i)?.align,
    }))
    return `<w:tbl><w:tblPr><w:tblW w:w="${this.width}" w:type="dxa"/><w:tblBorders><w:top ${rule}/><w:bottom ${rule}/><w:insideH ${rule}/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="${side}" w:type="dxa"/><w:right w:w="${side}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${wide.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${headCells ? row(headCells, true) : ''}${rows.map((cells) => row(cells, false)).join('')}</w:tbl>${AFTER}`
  }

  private chart(table: DataTable): string {
    const n = this.charts.push(table)
    const { kind = 'line' } = table.chart ?? {}
    // Lying bars need a line each. The others are as high as a hand is wide.
    const high =
      kind === 'bars'
        ? Math.min(7_200, 700 + table.rows.length * 340)
        : kind === 'dots'
          ? 5_200
          : 4_300
    const [cx, cy] = [this.width * EMU_PER_TWIP, high * EMU_PER_TWIP]
    return `<w:p><w:pPr><w:pStyle w:val="Chart"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${n}" name="Chart ${n}" descr="${esc(table.title)}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="${NS.drawing}"><a:graphicData uri="${NS.chart}"><c:chart xmlns:c="${NS.chart}" r:id="${this.rel('chart', `charts/chart${n}.xml`)}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  }

  part(part: DocPart): string {
    switch (part.is) {
      case 'box':
        return this.box(part.lines)
      case 'table':
        return part.rows.length > 0 ? this.table(part) : ''
      case 'chart':
        return part.table.chart ? this.chart(part.table) : ''
      case 'source':
        return this.paragraph(STYLE.source, part.text, '', part.mark)
      default:
        return this.paragraph(STYLE[part.is], part.text)
    }
  }
}

/** Two tables that touch are one to Word. */
const AFTER = '<w:p><w:pPr><w:pStyle w:val="Gap"/></w:pPr></w:p>'

// ── How it looks ─────────────────────────────────────────────────────

/** Calibri is on every computer that has Word, and it knows four alphabets. */
const LATIN = 'Calibri'
/** The one Word brings for the others. */
const OTHERS: Record<string, string> = {
  ja: 'Yu Gothic',
  ko: 'Malgun Gothic',
  zh: 'Microsoft YaHei',
  'zh-Hant': 'Microsoft JhengHei',
  'zh-TW': 'Microsoft JhengHei',
  th: 'Tahoma',
}
function fontsXml(language: string): string {
  const font = OTHERS[language] ?? OTHERS[language.split('-')[0]] ?? LATIN
  return `<w:rFonts w:ascii="${LATIN}" w:hAnsi="${LATIN}" w:cs="${font}" w:eastAsia="${font}"/>`
}

type Look = {
  id: string
  name: string
  size: number
  color?: string
  bold?: boolean
  before?: number
  after?: number
  line?: number
  /** With what follows it, on the same page. */
  next?: boolean
  outline?: number
  more?: string
  based?: string
}

const LOOKS: ReadonlyArray<Look> = [
  {
    id: 'Over',
    name: 'Question',
    size: 11,
    color: QUIET,
    after: 60,
    next: true,
  },
  {
    id: 'Title',
    name: 'Title',
    size: 25,
    bold: true,
    after: 140,
    line: 252,
    next: true,
  },
  { id: 'Lead', name: 'Lead', size: 13, after: 160, line: 288 },
  { id: 'Quiet', name: 'Small Print', size: 9, color: QUIET, after: 160 },
  {
    id: 'Aside',
    name: 'Aside',
    size: 9.5,
    color: QUIET,
    after: 80,
    next: true,
  },
  {
    id: 'Heading1',
    name: 'heading 1',
    size: 15,
    bold: true,
    before: 380,
    after: 100,
    next: true,
    outline: 0,
  },
  {
    id: 'Heading2',
    name: 'heading 2',
    size: 12,
    bold: true,
    before: 200,
    after: 50,
    next: true,
    outline: 1,
  },
  { id: 'BodyText', name: 'Body Text', size: 11, after: 120, line: 276 },
  {
    id: 'Quote',
    name: 'Quote',
    size: 11.5,
    after: 60,
    line: 276,
    more: `<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="${RULE}"/></w:pBdr><w:ind w:left="240"/>`,
  },
  {
    id: 'ListBullet',
    name: 'List Bullet',
    size: 11,
    after: 70,
    line: 270,
    more: '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>',
  },
  {
    id: 'Source',
    name: 'Source',
    size: 9.5,
    after: 90,
    line: 252,
    more: '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>',
  },
  { id: 'Chart', name: 'Chart', size: 11, before: 60, after: 120 },
  { id: 'Gap', name: 'Gap', size: 4, after: 80 },
  { id: 'BoxHead', name: 'Box Head', size: 12, bold: true },
  { id: 'BoxText', name: 'Box Text', size: 10.5, before: 50 },
  { id: 'Cell', name: 'Cell', size: 10, before: 50, after: 50 },
  {
    id: 'CellHead',
    name: 'Cell Head',
    size: 9,
    color: QUIET,
    before: 40,
    after: 40,
  },
  { id: 'CellSmall', name: 'Cell Small', size: 8, before: 50, after: 50 },
  {
    id: 'CellHeadSmall',
    name: 'Cell Head Small',
    size: 8,
    color: QUIET,
    before: 40,
    after: 40,
  },
  { id: 'Footer', name: 'footer', size: 8.5, color: QUIET },
]

const styleXml = ({
  id,
  name,
  size,
  color,
  bold,
  before = 0,
  after = 0,
  line = 240,
  next,
  outline,
  more = '',
}: Look) => {
  const [borders, rest] = more.startsWith('<w:pBdr>')
    ? [
        more.slice(0, more.indexOf('</w:pBdr>') + 9),
        more.slice(more.indexOf('</w:pBdr>') + 9),
      ]
    : ['', more]
  const [numbers, indent] = rest.startsWith('<w:numPr>')
    ? [rest, '']
    : ['', rest]
  return `<w:style w:type="paragraph"${/^(Heading|Title|Footer|Quote|List|Body)/.test(id) ? '' : ' w:customStyle="1"'} w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${outline === undefined ? '' : '<w:next w:val="BodyText"/>'}<w:qFormat/><w:pPr>${next ? '<w:keepNext/>' : ''}${id === 'Title' || outline !== undefined ? '<w:keepLines/>' : ''}${numbers}${borders}<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>${indent}${outline === undefined ? '' : `<w:outlineLvl w:val="${outline}"/>`}</w:pPr><w:rPr>${bold ? '<w:b/><w:bCs/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}<w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/></w:rPr></w:style>`
}

const stylesXml = (language: string) =>
  `<w:styles xmlns:w="${NS.word}"><w:docDefaults><w:rPrDefault><w:rPr>${fontsXml(language)}<w:color w:val="${INK}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${esc(language)}" w:eastAsia="${esc(language)}"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="005F8A"/><w:u w:val="single"/></w:rPr></w:style>${LOOKS.map(styleXml).join('')}</w:styles>`

const NUMBERING = `<w:numbering xmlns:w="${NS.word}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="340" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="440" w:hanging="440"/></w:pPr><w:rPr><w:color w:val="${QUIET}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`

const field = (name: string) =>
  `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${name} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`

/** The logo, on the line of the words after it. */
function logoXml(logo: Picture, id: number): string {
  const { cx, cy } = emuOf(logo)
  const name = `id="${id}" name="Logo" descr="${esc(logo.says)}"`
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr ${name}/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="${NS.drawing}"><a:graphicData uri="${NS.picture}"><pic:pic xmlns:pic="${NS.picture}"><pic:nvPicPr><pic:cNvPr ${name}/><pic:cNvPicPr/></pic:nvPicPr>${pictureXml(logo, 'rId1', 'pic')}</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
}

export function docxOf({
  title,
  at,
  language,
  paper,
  parts,
  foot,
}: Doc): Uint8Array {
  const file = new Package()
  const [wide, high] = PAPER[paper]
  const width = wide - 2 * MARGIN
  const writer = new Writer(width)
  const footer = writer.rel('footer', 'footer1.xml')
  writer.rel('styles', 'styles.xml')
  writer.rel('numbering', 'numbering.xml')
  writer.rel('settings', 'settings.xml')
  const body = parts.map((part) => writer.part(part)).join('')

  writer.charts.forEach((table, i) => {
    const n = i + 1
    const [sheet] = sheetNames([table.title])
    // The figures behind it, for whoever presses "Edit data" in Word.
    file.bytes(
      `word/embeddings/chart${n}.xlsx`,
      xlsxOf({
        title: table.title,
        at,
        tables: [{ ...table, chart: undefined }],
      }),
    )
    file.part(
      `word/charts/chart${n}.xml`,
      'chart',
      chartXml({ table, chart: table.chart!, sheet }, 'rId1'),
      [{ id: 'rId1', type: 'package', to: `../embeddings/chart${n}.xlsx` }],
    )
  })

  file.part(
    'word/document.xml',
    'document',
    `<w:document xmlns:w="${NS.word}" xmlns:r="${NS.rel}" xmlns:wp="${NS.inline}"><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="${footer}"/><w:pgSz w:w="${wide}" w:h="${high}"/><w:pgMar w:top="1134" w:right="${MARGIN}" w:bottom="1304" w:left="${MARGIN}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    writer.rels,
  )
  file.part('word/styles.xml', 'wordStyles', stylesXml(language))
  file.part('word/numbering.xml', 'numbering', NUMBERING)
  file.part(
    'word/settings.xml',
    'settings',
    `<w:settings xmlns:w="${NS.word}"><w:zoom w:percent="100"/><w:defaultTabStop w:val="708"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
  )
  const { logo } = foot
  if (logo) file.bytes('word/media/logo.png', logo.png)
  file.part(
    'word/footer1.xml',
    'footer',
    `<w:ftr xmlns:w="${NS.word}" xmlns:wp="${NS.inline}"><w:p><w:pPr><w:pStyle w:val="Footer"/><w:pBdr><w:top w:val="single" w:sz="6" w:space="9" w:color="${RULE}"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${width}"/></w:tabs></w:pPr>${logo ? logoXml(logo, writer.charts.length + 1) : ''}<w:r><w:t xml:space="preserve">${logo ? '    ' : ''}${esc(foot.text)}</w:t></w:r><w:r><w:tab/></w:r>${field('PAGE')}<w:r><w:t xml:space="preserve"> / </w:t></w:r>${field('NUMPAGES')}</w:p></w:ftr>`,
    logo ? [{ id: 'rId1', type: 'image', to: 'media/logo.png' }] : [],
  )
  file.about(title, at)
  file.rels('', [
    { id: 'rId1', type: 'officeDocument', to: 'word/document.xml' },
    { id: 'rId2', type: 'core', to: 'docProps/core.xml' },
  ])
  return file.zip()
}
