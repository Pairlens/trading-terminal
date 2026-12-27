// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chart as Word and Excel draw it themselves: it can be restyled, resized
 * and its figures opened. The same XML goes into both. Every value is written
 * twice, as the cell it is in and as what is in that cell, because a program
 * that does not open the sheet draws from the second one.
 */
import {
  DOWN,
  HEAT,
  INK,
  QUIET,
  RULE,
  SERIES,
  UP,
  formatOf,
  formatOfColumn,
  stored,
  valuesOf,
} from './table'
import { NS, esc } from './xml'
import type { Cell, DataChart, DataSeries, DataTable, Is } from './table'

/** `A`, `Z`, `AA`: what a sheet calls its columns. */
export function letterOf(column: number): string {
  let rest = column + 1
  let letters = ''
  while (rest > 0) {
    letters = String.fromCharCode(65 + ((rest - 1) % 26)) + letters
    rest = Math.floor((rest - 1) / 26)
  }
  return letters
}

type Drawn = { table: DataTable; chart: DataChart; sheet: string }

/** The cells of one column, under its header. */
function cells(
  { table, sheet }: Drawn,
  column: number,
  rows?: [number, number],
) {
  const letter = letterOf(column)
  const [from, to] = rows ?? [0, table.rows.length - 1]
  const quoted = `'${sheet.replace(/'/g, "''")}'`
  return esc(`${quoted}!$${letter}$${from + 2}:$${letter}$${to + 2}`)
}
const header = ({ sheet }: Drawn, column: number) =>
  esc(`'${sheet.replace(/'/g, "''")}'!$${letterOf(column)}$1`)

const points = (values: ReadonlyArray<Cell>) =>
  `<c:ptCount val="${values.length}"/>${values
    .map((value, i) =>
      value === null
        ? ''
        : `<c:pt idx="${i}"><c:v>${esc(String(value))}</c:v></c:pt>`,
    )
    .join('')}`

/** What stands along the axis: names, or days as numbers. */
function names(drawn: Drawn): string {
  const { table, chart } = drawn
  const { is } = table.columns[chart.along]
  const values = valuesOf(table, chart.along).map((value) => stored(value, is))
  const f = `<c:f>${cells(drawn, chart.along)}</c:f>`
  return is === 'text'
    ? `<c:strRef>${f}<c:strCache>${points(values)}</c:strCache></c:strRef>`
    : `<c:numRef>${f}<c:numCache><c:formatCode>${esc(formatOfColumn(table, chart.along))}</c:formatCode>${points(values)}</c:numCache></c:numRef>`
}

function figures(
  drawn: Drawn,
  column: number,
  rows?: [number, number],
): string {
  const { table } = drawn
  const { is } = table.columns[column]
  const all = valuesOf(table, column).map((value) =>
    typeof value === 'number' ? stored(value, is) : null,
  )
  const [from, to] = rows ?? [0, all.length - 1]
  return `<c:numRef><c:f>${cells(drawn, column, rows)}</c:f><c:numCache><c:formatCode>${esc(formatOfColumn(table, column))}</c:formatCode>${points(all.slice(from, to + 1))}</c:numCache></c:numRef>`
}

// ── How it looks ─────────────────────────────────────────────────────

const solid = (color: string) =>
  `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`

const fill = (color: string) =>
  `<c:spPr>${solid(color)}<a:ln><a:noFill/></a:ln></c:spPr>`

const stroke = (color: string, width: number, dashed?: boolean) =>
  `<c:spPr><a:ln w="${Math.round(width * 12_700)}" cap="rnd">${solid(color)}${dashed ? '<a:prstDash val="sysDash"/>' : ''}<a:round/></a:ln></c:spPr>`

/** Without a theme to look it up in, a chart falls back to another one. */
const FONT = '<a:latin typeface="Calibri"/>'

const letters = (size = 900, color = QUIET) =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}" b="0">${solid(color)}${FONT}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`

const colorOf = ({ color }: DataSeries, i: number) =>
  color ?? SERIES[i % SERIES.length]

/** One bar in a colour of its own. */
const painted = (idx: number, color: string) =>
  `<c:dPt><c:idx val="${idx}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/>${fill(color)}</c:dPt>`

const shown = (what: 'val' | 'name', format?: string, place?: string) =>
  `<c:dLbls>${format ? `<c:numFmt formatCode="${esc(format)}" sourceLinked="0"/>` : ''}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${letters(900, INK)}${place ? `<c:dLblPos val="${place}"/>` : ''}<c:showLegendKey val="0"/><c:showVal val="${what === 'val' ? 1 : 0}"/><c:showCatName val="0"/><c:showSerName val="${what === 'name' ? 1 : 0}"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`

const called = (drawn: Drawn, column: number) =>
  `<c:tx><c:strRef><c:f>${header(drawn, column)}</c:f><c:strCache>${points([drawn.table.columns[column].name])}</c:strCache></c:strRef></c:tx>`

// ── The axes ─────────────────────────────────────────────────────────

const ALONG = 111
const UPWARDS = 112

const grid = `<c:majorGridlines><c:spPr><a:ln w="6350">${solid(RULE)}</a:ln></c:spPr></c:majorGridlines>`
const quietLine = `<c:spPr><a:ln w="6350">${solid(RULE)}</a:ln></c:spPr>`
const noLine = '<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>'

const title = (text?: string, turned = false) =>
  text
    ? `<c:title><c:tx><c:rich><a:bodyPr${turned ? ' rot="-5400000" vert="horz"' : ''}/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="0">${solid(QUIET)}${FONT}</a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="900" b="0">${solid(QUIET)}${FONT}</a:rPr><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`
    : ''

/** How many days a tick of the axis is, so that five or six of them fit. */
function every(days: ReadonlyArray<Cell>): string {
  const at = days.filter((value) => typeof value === 'number')
  const span =
    at.length > 1 ? (Math.max(...at) - Math.min(...at)) / 86_400_000 : 0
  if (span > 1_100)
    return '<c:majorUnit val="1"/><c:majorTimeUnit val="years"/>'
  if (span > 75)
    return `<c:majorUnit val="${Math.max(1, Math.round(span / 180))}"/><c:majorTimeUnit val="months"/>`
  return `<c:majorUnit val="${Math.max(1, Math.round(span / 6))}"/><c:majorTimeUnit val="days"/>`
}

const dayFormat = (days: ReadonlyArray<Cell>) => {
  const at = days.filter((value) => typeof value === 'number')
  const span =
    at.length > 1 ? (Math.max(...at) - Math.min(...at)) / 86_400_000 : 0
  return span > 1_100 ? 'yyyy' : span > 75 ? 'mmm yyyy' : 'd mmm'
}

/** Round ends around prices, five steps or so apart. */
function around({ table, chart }: Drawn): string {
  if (!chart.close) return ''
  const figures = chart.series.flatMap(({ column }) =>
    valuesOf(table, column).filter((value) => typeof value === 'number'),
  )
  if (figures.length === 0) return ''
  const [low, high] = [Math.min(...figures), Math.max(...figures)]
  if (low <= 0 || high === low) return ''
  const rough = (high - low) / 5
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].find((n) => n * power >= rough)! * power
  const end = (value: number) => Number((value * step).toPrecision(10))
  return `<c:max val="${end(Math.ceil(high / step))}"/><c:min val="${end(Math.floor(low / step))}"/>`
}

function axes(drawn: Drawn): string {
  const { table, chart } = drawn
  const lying = chart.kind === 'bars'
  const along = table.columns[chart.along]
  const values = valuesOf(table, chart.along)
  const upIs = table.columns[chart.series[0].column].is
  const format = axisFormat(upIs, chart, table)
  const days = along.is === 'day'
  const place = lying ? ['l', 't'] : ['b', 'l']
  // A name beside its bar reads from the top, and a sheet counts from below.
  const order = `<c:scaling><c:orientation val="${lying ? 'maxMin' : 'minMax'}"/></c:scaling>`
  const names = `<c:axId val="${ALONG}"/>${order}<c:delete val="0"/><c:axPos val="${place[0]}"/>${title(chart.across)}<c:numFmt formatCode="${esc(days ? dayFormat(values) : formatOfColumn(table, chart.along))}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${quietLine}${letters()}<c:crossAx val="${UPWARDS}"/><c:crosses val="autoZero"/><c:auto val="0"/>`
  const first = days
    ? `<c:dateAx>${names}<c:lblOffset val="100"/><c:baseTimeUnit val="days"/>${every(values)}</c:dateAx>`
    : `<c:catAx>${names}<c:lblAlgn val="ctr"/><c:lblOffset val="100"/>${values.length > 24 ? `<c:tickLblSkip val="${Math.ceil(values.length / 8)}"/>` : ''}<c:noMultiLvlLbl val="0"/></c:catAx>`
  // A bar that says its own figure needs no scale beside it.
  const scale = chart.labels ? 1 : 0
  return `${first}<c:valAx><c:axId val="${UPWARDS}"/><c:scaling><c:orientation val="minMax"/>${around(drawn)}</c:scaling><c:delete val="${scale}"/><c:axPos val="${place[1]}"/>${scale ? '' : grid}${title(chart.up, !lying)}<c:numFmt formatCode="${esc(format)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="${lying ? 'high' : 'nextTo'}"/>${noLine}${letters()}<c:crossAx val="${ALONG}"/><c:crosses val="autoZero"/><c:crossBetween val="${chart.kind === 'line' || chart.kind === 'area' ? 'midCat' : 'between'}"/></c:valAx>`
}

/** The scale has rounder figures than the table. */
function axisFormat(
  is: Is,
  { series, million }: DataChart,
  table: DataTable,
): string {
  if (is === 'percent') return '+0%;-0%;0%'
  if (is === 'share') return '0%'
  const most = Math.max(
    ...series.flatMap(({ column }) =>
      valuesOf(table, column).map((value) =>
        typeof value === 'number' ? Math.abs(value) : 0,
      ),
    ),
  )
  if (million && most >= 5_000_000)
    return `#,##0,,"${million.replace(/"/g, '')}"`
  return most >= 20 ? '#,##0' : most >= 1 ? '#,##0.0' : 'General'
}

// ── The kinds ────────────────────────────────────────────────────────

const ids = `<c:axId val="${ALONG}"/><c:axId val="${UPWARDS}"/>`

function lines(drawn: Drawn): string {
  const { table, chart } = drawn
  const few = table.rows.length <= 24
  return `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${chart.series
    .map((one, i) => {
      const color = colorOf(one, i)
      const marker =
        few && !one.dashed
          ? `<c:marker><c:symbol val="circle"/><c:size val="5"/>${fill(color)}</c:marker>`
          : '<c:marker><c:symbol val="none"/></c:marker>'
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${called(drawn, one.column)}${stroke(color, one.width ?? 1.75, one.dashed)}${marker}<c:cat>${names(drawn)}</c:cat><c:val>${figures(drawn, one.column)}</c:val><c:smooth val="0"/></c:ser>`
    })
    .join('')}<c:marker val="1"/>${ids}</c:lineChart>`
}

function area(drawn: Drawn): string {
  return `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${drawn.chart.series
    .map((one, i) => {
      const color = colorOf(one, i)
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${called(drawn, one.column)}<c:spPr><a:solidFill><a:srgbClr val="${color}"><a:alpha val="30000"/></a:srgbClr></a:solidFill><a:ln w="15875">${solid(color)}</a:ln></c:spPr><c:cat>${names(drawn)}</c:cat><c:val>${figures(drawn, one.column)}</c:val></c:ser>`
    })
    .join('')}${ids}</c:areaChart>`
}

function bars(drawn: Drawn): string {
  const { table, chart } = drawn
  const stacked = chart.kind === 'stack'
  const ownColor = (value: Cell, row: number) =>
    chart.colors?.[row] ??
    (chart.signed && typeof value === 'number'
      ? value < 0
        ? DOWN
        : UP
      : undefined)
  return `<c:barChart><c:barDir val="${chart.kind === 'bars' ? 'bar' : 'col'}"/><c:grouping val="${stacked ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${chart.series
    .map((one, i) => {
      const color = colorOf(one, i)
      const points = valuesOf(table, one.column)
        .map((value, row) => {
          const own = ownColor(value, row)
          return own && own !== color ? painted(row, own) : ''
        })
        .join('')
      const labels = chart.labels
        ? shown(
            'val',
            formatOfColumn(table, one.column),
            stacked ? 'ctr' : 'outEnd',
          )
        : ''
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${called(drawn, one.column)}${fill(color)}<c:invertIfNegative val="0"/>${points}${labels}<c:cat>${names(drawn)}</c:cat><c:val>${figures(drawn, one.column)}</c:val></c:ser>`
    })
    .join(
      '',
    )}<c:gapWidth val="${chart.kind === 'bars' ? 45 : 35}"/>${stacked || chart.over ? '<c:overlap val="100"/>' : ''}${ids}</c:barChart>`
}

/**
 * One series per dot, so that each can say its name: labels taken from cells
 * are an addition of 2013 that half of the programs pass over.
 */
function dots(drawn: Drawn): string {
  const { table, chart } = drawn
  const [{ column, color = SERIES[0] }] = chart.series
  const word = chart.names ?? 0
  const axis = (
    id: number,
    other: number,
    place: string,
    words: string | undefined,
    is: Is,
  ) =>
    `<c:valAx><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${place}"/>${grid}${title(words, place === 'l')}<c:numFmt formatCode="${esc(is === 'percent' ? '+0%;-0%;0%' : 'General')}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${quietLine}${letters()}<c:crossAx val="${other}"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`
  return `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${table.rows
    .map((row, i) => {
      const at: [number, number] = [i, i]
      const own = chart.colors?.[i] ?? color
      const name = esc(String(row[word] ?? ''))
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>${cells(drawn, word, at)}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${name}</c:v></c:pt></c:strCache></c:strRef></c:tx><c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="${chart.colors?.[i] ? 10 : 7}"/>${fill(own)}</c:marker>${shown('name', undefined, 'r')}<c:xVal>${figures(drawn, chart.along, at)}</c:xVal><c:yVal>${figures(drawn, column, at)}</c:yVal><c:smooth val="0"/></c:ser>`
    })
    .join(
      '',
    )}${ids}</c:scatterChart>${axis(ALONG, UPWARDS, 'b', chart.across, table.columns[chart.along].is)}${axis(UPWARDS, ALONG, 'l', chart.up, table.columns[column].is)}`
}

/**
 * Steps have no chart of their own that older programs know. It is a stack
 * whose lowest part can not be seen, and those parts are not in the table.
 */
const WHOLE = 'C9C3BA'

function steps(drawn: Drawn): string {
  const { table, chart } = drawn
  const { column } = chart.series[0]
  const { is } = table.columns[column]
  const values = valuesOf(table, column).map((value) =>
    typeof value === 'number' ? value : 0,
  )
  const last = values.length - 1
  let level = 0
  const rows = values.map((value, i) => {
    if (i === 0 || i === last) {
      level = value
      return { under: null, whole: value, up: null, down: null }
    }
    const before = level
    level += value
    return {
      under: Math.min(before, level),
      whole: null,
      up: value >= 0 ? value : null,
      down: value < 0 ? -value : null,
    }
  })
  const format = formatOf(is, values)
  const part = (
    i: number,
    key: 'under' | 'whole' | 'up' | 'down',
    look: string,
    label?: string,
  ) =>
    `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${look}<c:invertIfNegative val="0"/>${label ? shown('val', label, 'inEnd') : ''}<c:cat>${names(drawn)}</c:cat><c:val><c:numLit><c:formatCode>General</c:formatCode>${points(rows.map((row) => row[key]))}</c:numLit></c:val></c:ser>`
  const none = '<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>'
  return `<c:barChart><c:barDir val="col"/><c:grouping val="stacked"/><c:varyColors val="0"/>${part(0, 'under', none)}${part(1, 'whole', fill(WHOLE), format)}${part(2, 'up', fill(HEAT.up), `+${format}`)}${part(3, 'down', fill(HEAT.down), `-${format}`)}<c:gapWidth val="25"/><c:overlap val="100"/>${ids}</c:barChart>`
}

/** The whole chart. `book` is the workbook that a document carries with it. */
export function chartXml(
  { table, sheet, chart }: Drawn,
  book?: string,
): string {
  const drawn = { table, sheet, chart }
  const { kind, series } = chart
  const plot =
    kind === 'dots'
      ? dots(drawn)
      : `${kind === 'line' ? lines(drawn) : kind === 'area' ? area(drawn) : kind === 'steps' ? steps(drawn) : bars(drawn)}${axes(drawn)}`
  const legend =
    series.length > 1
      ? `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${letters(900, INK)}</c:legend>`
      : ''
  return `<c:chartSpace xmlns:c="${NS.chart}" xmlns:a="${NS.drawing}" xmlns:r="${NS.rel}"><c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>${plot}<c:spPr><a:noFill/></c:spPr></c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="${kind === 'line' ? 'span' : 'gap'}"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${letters()}${book ? `<c:externalData r:id="${book}"><c:autoUpdate val="0"/></c:externalData>` : ''}</c:chartSpace>`
}
