// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Something the library can draw on without a browser. It takes what a canvas
// takes and writes it down as SVG, so the pictures on the pages under /charts
// are drawn by the same code that draws the running chart. Only what the
// library uses is here.

const PLAIN = [1, 0, 0, 1, 0, 0] as const
type Matrix = readonly [number, number, number, number, number, number]

interface Pen {
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  lineCap: string
  lineJoin: string
  globalAlpha: number
  font: string
  textAlign: string
  textBaseline: string
  dash: ReadonlyArray<number>
}

const FRESH: Pen = {
  fillStyle: '#000',
  strokeStyle: '#000',
  lineWidth: 1,
  lineCap: 'butt',
  lineJoin: 'miter',
  globalAlpha: 1,
  font: '10px sans-serif',
  textAlign: 'left',
  textBaseline: 'alphabetic',
  dash: [],
}

const short = (value: number) => String(Math.round(value * 10) / 10)
const escape = (text: string) =>
  text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`)

/** `rgba(1, 2, 3, 0.4)` and `#11223344` as a colour and how much of it. */
function colorOf(value: string): [string, number] {
  const parts = /^rgba?\(([^)]+)\)$/.exec(value)?.[1].split(',').map(Number)
  if (parts) {
    const [r, g, b, a = 1] = parts
    const hex = [r, g, b].map((one) => one.toString(16).padStart(2, '0'))
    return [`#${hex.join('')}`, a]
  }
  if (/^#[\da-f]{8}$/i.test(value))
    return [value.slice(0, 7), parseInt(value.slice(7), 16) / 255]
  return [value, 1]
}

/** A path that is moved and stretched, the way the shapes are drawn. */
class ShapePath {
  constructor(
    public d = '',
    public matrix: Matrix = PLAIN,
  ) {}
  addPath(path: ShapePath, matrix?: { m: Matrix }) {
    this.d = path.d
    this.matrix = matrix?.m ?? PLAIN
  }
}
class ShapeMatrix {
  m: Matrix = PLAIN
  constructor(from?: Matrix) {
    if (from) this.m = from
  }
  translateSelf(x: number, y: number) {
    const [a, b, c, d, e, f] = this.m
    this.m = [a, b, c, d, a * x + c * y + e, b * x + d * y + f]
    return this
  }
  scaleSelf(x: number, y = x) {
    const [a, b, c, d, e, f] = this.m
    this.m = [a * x, b * x, c * y, d * y, e, f]
    return this
  }
  translate(x: number, y: number) {
    return new ShapeMatrix(this.m).translateSelf(x, y)
  }
  scale(x: number, y = x) {
    return new ShapeMatrix(this.m).scaleSelf(x, y)
  }
}

export class Paper {
  readonly canvas: { width: number; height: number }
  /** Everything drawn so far. Marks that look alike are one mark. */
  private marks: Array<{ looks: string; d: string } | string> = []
  private pen: Pen = { ...FRESH }
  private pens: Array<Pen> = []
  private d = ''
  private at = [0, 0]

  constructor(
    width: number,
    height: number,
    /** How much thicker lines are than on the running chart, for a picture that
     * is looked at from further away. */
    private readonly bold = 1,
    /** The same for letters. */
    private readonly letters = 1,
  ) {
    this.canvas = { width, height }
  }

  /** Runs what draws with the two things it expects from a browser. */
  draw(drawing: (context: CanvasRenderingContext2D) => void) {
    const here = globalThis as Record<string, unknown>
    const before = [here.Path2D, here.DOMMatrix]
    here.Path2D = ShapePath
    here.DOMMatrix = ShapeMatrix
    try {
      drawing(this.context())
    } finally {
      ;[here.Path2D, here.DOMMatrix] = before
    }
    return this
  }

  toString() {
    return this.marks
      .map((mark) =>
        typeof mark === 'string' ? mark : `<path ${mark.looks} d="${mark.d}"/>`,
      )
      .join('')
  }

  private context(): CanvasRenderingContext2D {
    const pen = new Set(Object.keys(FRESH))
    return new Proxy(this as unknown as CanvasRenderingContext2D, {
      get: (_, name: string) => {
        if (pen.has(name)) return this.pen[name as keyof Pen]
        const part = (this as unknown as Record<string, unknown>)[name]
        if (part === undefined) throw new Error(`No ${name} on this paper`)
        return typeof part === 'function' ? part.bind(this) : part
      },
      set: (_, name: string, value: unknown) => {
        if (!pen.has(name)) throw new Error(`No ${name} on this paper`)
        this.pen = { ...this.pen, [name]: value }
        return true
      },
    })
  }

  private put(looks: string, d: string) {
    if (!d) return
    const last = this.marks.at(-1)
    if (typeof last === 'object' && last.looks === looks) last.d += d
    else this.marks.push({ looks, d })
  }
  private filled() {
    const [color, share] = colorOf(this.pen.fillStyle)
    const alpha = share * this.pen.globalAlpha
    return `fill="${color}"${alpha < 1 ? ` fill-opacity="${alpha.toFixed(2)}"` : ''}`
  }
  private stroked() {
    const { strokeStyle, globalAlpha, lineWidth, lineCap, lineJoin, dash } =
      this.pen
    const [color, share] = colorOf(strokeStyle)
    const alpha = share * globalAlpha
    return [
      'fill="none"',
      `stroke="${color}"`,
      `stroke-width="${short(lineWidth * this.bold)}"`,
      ...(alpha < 1 ? [`stroke-opacity="${alpha.toFixed(2)}"`] : []),
      ...(dash.length ? [`stroke-dasharray="${dash.join(' ')}"`] : []),
      // Dots are dashes of no length: their round ends are all there is.
      ...(lineCap === 'round' ? ['stroke-linecap="round"'] : []),
      ...(lineJoin === 'round' ? ['stroke-linejoin="round"'] : []),
    ].join(' ')
  }
  private go(sign: string, ...values: Array<number>) {
    this.d += sign + values.map(short).join(' ')
    this.at = values.slice(-2)
  }

  // ── What a canvas can do ──
  save() {
    this.pens.push(this.pen)
  }
  restore() {
    this.pen = this.pens.pop() ?? this.pen
  }
  setLineDash(dash: ReadonlyArray<number>) {
    this.pen = { ...this.pen, dash }
  }
  getTransform() {
    return { a: 1 }
  }
  beginPath() {
    this.d = ''
  }
  closePath() {
    this.d += 'Z'
  }
  moveTo(x: number, y: number) {
    this.go('M', x, y)
  }
  lineTo(x: number, y: number) {
    // Far outside the picture there is nothing to see.
    if (Math.abs(x) < 9e4 && Math.abs(y) < 9e4) return this.go('L', x, y)
    const [fromX, fromY] = this.at
    const share = 3000 / Math.hypot(x - fromX, y - fromY)
    this.go('L', fromX + (x - fromX) * share, fromY + (y - fromY) * share)
  }
  quadraticCurveTo(x1: number, y1: number, x: number, y: number) {
    this.go('Q', x1, y1, x, y)
  }
  arc(
    x: number,
    y: number,
    radius: number,
    from: number,
    to: number,
    back = false,
  ) {
    this.ellipse(x, y, radius, radius, 0, from, to, back)
  }
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    _turned: number,
    from: number,
    to: number,
    back = false,
  ) {
    const spot = (angle: number) =>
      [x + rx * Math.cos(angle), y + ry * Math.sin(angle)] as const
    const sweep = back ? 0 : 1
    // The way round a canvas goes: always onwards in its own direction.
    const round = Math.PI * 2
    const turned = back ? from - to : to - from
    const way =
      turned > round ? round : ((turned % round) + round) % round || turned
    to = from + (back ? -way : way)
    const half = (from + to) / 2
    const [startX, startY] = spot(from)
    this.go(this.d ? 'L' : 'M', startX, startY)
    // In two halves, because one arc cannot be a whole circle.
    for (const angle of [half, to]) {
      const [endX, endY] = spot(angle)
      this.d += `A${short(rx)} ${short(ry)} 0 0 ${sweep} ${short(endX)} ${short(endY)}`
    }
  }
  rect(x: number, y: number, width: number, height: number) {
    this.d += `M${short(x)} ${short(y)}h${short(width)}v${short(height)}h${short(-width)}Z`
  }
  roundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radii: number | ReadonlyArray<number> = 0,
  ) {
    const most = Math.min(width, height) / 2
    const [topLeft, topRight, right, left] = (
      typeof radii === 'number' ? [radii, radii, radii, radii] : radii
    ).map((radius) => Math.min(radius, most))
    const bend = (radius: number, dx: number, dy: number) =>
      radius
        ? `a${short(radius)} ${short(radius)} 0 0 1 ${short(dx)} ${short(dy)}`
        : ''
    this.d += [
      `M${short(x + topLeft)} ${short(y)}h${short(width - topLeft - topRight)}`,
      bend(topRight, topRight, topRight),
      `v${short(height - topRight - right)}`,
      bend(right, -right, right),
      `h${short(right + left - width)}`,
      bend(left, -left, -left),
      `v${short(left + topLeft - height)}`,
      bend(topLeft, topLeft, -topLeft),
      'Z',
    ].join('')
  }
  fill(path?: ShapePath) {
    if (path instanceof ShapePath) this.shape(path, this.filled())
    else this.put(this.filled(), this.d)
  }
  stroke(path?: ShapePath) {
    if (path instanceof ShapePath)
      this.shape(path, `${this.stroked()} vector-effect="non-scaling-stroke"`)
    else this.put(this.stroked(), this.d)
  }
  fillRect(x: number, y: number, width: number, height: number) {
    this.put(
      this.filled(),
      `M${short(x)} ${short(y)}h${short(width)}v${short(height)}h${short(-width)}Z`,
    )
  }
  strokeRect(x: number, y: number, width: number, height: number) {
    this.put(
      this.stroked(),
      `M${short(x)} ${short(y)}h${short(width)}v${short(height)}h${short(-width)}Z`,
    )
  }
  /** Every letter of the font the page has for this is as wide as the next. */
  measureText(text: string) {
    return { width: text.length * this.size() * 0.6 }
  }
  fillText(text: string, x: number, y: number) {
    const { textAlign, textBaseline } = this.pen
    const anchor = { center: 'middle', right: 'end' }[textAlign]
    this.marks.push(
      `<text ${this.filled()} x="${short(x)}" y="${short(y)}" font-size="${this.size()}"${
        anchor ? ` text-anchor="${anchor}"` : ''
      }${textBaseline === 'middle' ? ' dominant-baseline="central"' : ''}>${escape(text)}</text>`,
    )
  }

  private size() {
    const size = Number(/([\d.]+)px/.exec(this.pen.font)?.[1] ?? 10)
    return Math.round(size * this.letters * 10) / 10
  }
  private shape({ d, matrix }: ShapePath, looks: string) {
    this.marks.push(
      `<path ${looks} transform="matrix(${matrix.map((one) => +one.toFixed(3)).join(' ')})" d="${d}"/>`,
    )
  }
}
