// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a Word document and an Excel workbook have in common: XML in a zip.
 *
 * Both are written by hand here. The libraries that do it are ten times the
 * size of what a report needs, and the charts in them are the part none of
 * them does.
 */
import { strToU8, zipSync } from 'fflate'

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
}

/** What XML 1.0 has no way to write. One of these and Word opens nothing. */
// eslint-disable-next-line no-control-regex
const UNWRITABLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g

/** Words of a page or a model, safe in a text and in an attribute. */
export const esc = (text: string): string =>
  text.replace(UNWRITABLE, '').replace(/[&<>"]/g, (letter) => ENTITIES[letter])

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

const OFFICE = 'http://schemas.openxmlformats.org'
export const NS = {
  main: `${OFFICE}/spreadsheetml/2006/main`,
  word: `${OFFICE}/wordprocessingml/2006/main`,
  drawing: `${OFFICE}/drawingml/2006/main`,
  chart: `${OFFICE}/drawingml/2006/chart`,
  inline: `${OFFICE}/drawingml/2006/wordprocessingDrawing`,
  sheet: `${OFFICE}/drawingml/2006/spreadsheetDrawing`,
  picture: `${OFFICE}/drawingml/2006/picture`,
  rel: `${OFFICE}/officeDocument/2006/relationships`,
  package: `${OFFICE}/package/2006`,
} as const

const TYPES = {
  book: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
  worksheet:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml',
  bookStyles:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml',
  drawing: 'application/vnd.openxmlformats-officedocument.drawing+xml',
  chart: 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml',
  document:
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
  wordStyles:
    'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml',
  numbering:
    'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml',
  settings:
    'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml',
  footer:
    'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml',
  core: 'application/vnd.openxmlformats-package.core-properties+xml',
} as const

export type PartType = keyof typeof TYPES
export type RelType =
  | 'officeDocument'
  | 'worksheet'
  | 'styles'
  | 'drawing'
  | 'chart'
  | 'numbering'
  | 'settings'
  | 'footer'
  | 'image'
  | 'hyperlink'
  | 'package'
  | 'core'

/** A PNG, as large as it stands in the document, in points. */
export type Picture = {
  png: Uint8Array
  wide: number
  high: number
  /** For whoever cannot see it. */
  says: string
}

const EMU_PER_POINT = 12_700

/** Its size as a drawing counts it. */
export const emuOf = ({ wide, high }: Picture) => ({
  cx: Math.round(wide * EMU_PER_POINT),
  cy: Math.round(high * EMU_PER_POINT),
})

/** What Word and Excel say alike about a picture: which file, and how large. */
export const pictureXml = (picture: Picture, rel: string, of: 'pic' | 'xdr') =>
  `<${of}:blipFill><a:blip xmlns:r="${NS.rel}" r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></${of}:blipFill><${of}:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emuOf(picture).cx}" cy="${emuOf(picture).cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></${of}:spPr>`

export type Rel = { id: string; type: RelType; to: string; outside?: boolean }

const relType = (type: RelType): string =>
  type === 'core'
    ? `${NS.package}/relationships/metadata/core-properties`
    : `${NS.rel}/${type}`

/** The files of a document, and what each of them leans on. */
export class Package {
  private readonly files: Record<string, Uint8Array> = {}
  private readonly types: Array<string> = []

  constructor() {
    // It has to come first in the zip, and is only known at the end.
    this.files['[Content_Types].xml'] = new Uint8Array()
  }

  part(path: string, type: PartType, xml: string, rels: Array<Rel> = []): void {
    this.files[path] = strToU8(HEAD + xml)
    this.types.push(
      `<Override PartName="/${path}" ContentType="${TYPES[type]}"/>`,
    )
    if (rels.length > 0) this.rels(path, rels)
  }

  bytes(path: string, content: Uint8Array): void {
    this.files[path] = content
  }

  /** Of the whole package when there is no path. */
  rels(path: string, rels: Array<Rel>): void {
    const cut = path.lastIndexOf('/') + 1
    const xml = rels
      .map(
        ({ id, type, to, outside }) =>
          `<Relationship Id="${id}" Type="${relType(type)}" Target="${esc(to)}"${outside ? ' TargetMode="External"' : ''}/>`,
      )
      .join('')
    this.files[`${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`] = strToU8(
      `${HEAD}<Relationships xmlns="${NS.package}/relationships">${xml}</Relationships>`,
    )
  }

  /** Who made it and when. The person who asked is nobody's business. */
  about(title: string, at: Date): void {
    const when = at.toISOString().replace(/\.\d+Z$/, 'Z')
    this.part(
      'docProps/core.xml',
      'core',
      `<cp:coreProperties xmlns:cp="${NS.package}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>Pairlens</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${when}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${when}</dcterms:modified></cp:coreProperties>`,
    )
  }

  zip(): Uint8Array {
    this.files['[Content_Types].xml'] = strToU8(
      `${HEAD}<Types xmlns="${NS.package}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>${this.types.join('')}</Types>`,
    )
    return zipSync(this.files)
  }
}
