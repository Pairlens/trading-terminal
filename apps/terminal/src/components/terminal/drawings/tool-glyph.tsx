// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A picture for every drawing tool, 24 by 24: what the tool leaves on a chart,
 * so no two of them look the same.
 */

/** How a part is drawn. `area` lies under the lines, `up` and `down` are money. */
type Part =
  'line' | 'faint' | 'dotted' | 'wide' | 'solid' | 'area' | 'up' | 'down'

const GLYPHS: Record<string, ReadonlyArray<[Part, string]>> = {
  line: [
    ['line', 'M5 19 19 5'],
    [
      'solid',
      'M2.9 19a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M16.9 5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0',
    ],
  ],
  ray: [
    ['line', 'M4.5 19.5 12 12'],
    ['faint', 'M12 12 21.5 2.5'],
    [
      'solid',
      'M2.4 19.5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M9.9 12a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0',
    ],
  ],
  xline: [
    ['faint', 'M2 22 22 2'],
    ['line', 'M8 16 16 8'],
    [
      'solid',
      'M5.9 16a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M13.9 8a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0',
    ],
  ],
  'info-line': [
    ['line', 'M4 20 11 11'],
    [
      'solid',
      'M1.9 20a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M12.5 3h7a2.5 2.5 0 0 1 2.5 2.5v3a2.5 2.5 0 0 1-2.5 2.5h-7a2.5 2.5 0 0 1-2.5-2.5v-3a2.5 2.5 0 0 1 2.5-2.5z',
    ],
  ],
  'trend-angle': [
    ['line', 'M3.5 19.5 17 5'],
    ['faint', 'M3.5 19.5H20'],
    ['line', 'M13.5 19.5a10 10 0 0 0-3.2-7.3'],
  ],
  hline: [
    ['line', 'M2.5 12h19'],
    [
      'solid',
      'M11.5 9h1a3 3 0 0 1 3 3v0a3 3 0 0 1-3 3h-1a3 3 0 0 1-3-3v-0a3 3 0 0 1 3-3z',
    ],
  ],
  hray: [
    ['line', 'M5 12h16.5'],
    ['solid', 'M2.4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0'],
  ],
  vline: [
    ['line', 'M12 2.5v19'],
    [
      'solid',
      'M12 8.5h0a3 3 0 0 1 3 3v1a3 3 0 0 1-3 3h-0a3 3 0 0 1-3-3v-1a3 3 0 0 1 3-3z',
    ],
  ],
  crossline: [
    ['line', 'M12 2.5v19M2.5 12h19'],
    ['solid', 'M9.4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0'],
  ],
  channel: [
    ['area', 'M3 12.5 17 4l4 7.5L7 20z'],
    ['line', 'M3 12.5 17 4M7 20 21 11.5'],
  ],
  pitchfork: [
    ['line', 'M3 21 21 3M7.5 9.5 14 3M14.5 16.5 21 10'],
    ['faint', 'M7.5 9.5 14.5 16.5'],
  ],
  'fib-channel': [
    ['area', 'M4 13.5 17 5.5l1.7 3.2L5.7 16.7z'],
    ['line', 'M3 10.5 16 2.5M8 21.5 21 13.5'],
    ['faint', 'M4.6 14 17.6 6M6.3 17.6 19.3 9.6'],
  ],
  fibonacci: [
    ['area', 'M3 10h18v4.5H3z'],
    ['line', 'M3 3.5h18M3 20.5h18'],
    ['faint', 'M3 10h18M3 14.5h18'],
  ],
  'fib-extension': [
    ['line', 'M2.5 20.5 7 11l4 6'],
    ['area', 'M12 5h9.5v5H12z'],
    ['faint', 'M12 17h9.5M12 10h9.5'],
    ['line', 'M12 5h9.5'],
  ],
  'fib-time-zone': [
    ['line', 'M4 3.5v17M7.5 3.5v17'],
    ['faint', 'M12.5 3.5v17M20 3.5v17'],
    ['area', 'M12.5 3.5H20v17h-7.5z'],
  ],
  'fib-wedge': [
    ['area', 'M4 20 9.6 9.1a12 12 0 0 1 5.3 5.4z'],
    ['line', 'M12 4 4 20l16-8'],
    ['faint', 'M9.6 9.1a12 12 0 0 1 5.3 5.4'],
    ['line', 'M12 4a18 18 0 0 1 8 8'],
  ],
  'gann-fan': [
    ['line', 'M3.5 20.5 20.5 3.5'],
    ['faint', 'M3.5 20.5 12 3M3.5 20.5 6 3M3.5 20.5 21 12M3.5 20.5 21 18'],
  ],
  'gann-box': [
    [
      'line',
      'M5 3.5h14a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5h-14a1.5 1.5 0 0 1-1.5-1.5v-14a1.5 1.5 0 0 1 1.5-1.5z',
    ],
    ['faint', 'M12 3.5v17M3.5 12h17M3.5 20.5l17-17'],
  ],
  'abcd-pattern': [
    ['line', 'M3 19.5 9 6l5.5 8L21 3.5'],
    [
      'solid',
      'M0.9 19.5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M6.9 6a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M12.4 14a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M18.9 3.5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0',
    ],
  ],
  'xabcd-pattern': [
    ['area', 'M2.5 17 8 5l4 8.5zM12 13.5 16 7l5.5 12z'],
    ['line', 'M2.5 17 8 5l4 8.5L16 7l5.5 12'],
  ],
  'head-shoulders': [
    ['faint', 'M2 16h20'],
    ['area', 'M4.5 16 8 16 12 5l4 11z'],
    ['line', 'M2.5 20 5.5 11 8.5 16 12 5l3.5 11 3-5 3 9'],
  ],
  'triangle-pattern': [
    ['area', 'M4 4.5 20 11 4 19.5z'],
    ['faint', 'M3 4 21 11.4M3 20 21 10.6'],
    ['line', 'M4 17.5 7 6.5l3.2 9 3-7 2.3 4.5 2.5-2.4'],
  ],
  'elliott-wave': [
    ['line', 'M2.5 20.5 7 11.5l2.5 4L14 5.5l3 6 4.5-9'],
    [
      'solid',
      'M4.9 11.5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M11.9 5.5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M19.4 2.5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0',
    ],
  ],
  rectangle: [
    ['area', 'M3 6h18v12H3z'],
    [
      'line',
      'M4.5 6h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-15a1.5 1.5 0 0 1-1.5-1.5v-9a1.5 1.5 0 0 1 1.5-1.5z',
    ],
  ],
  'rotated-rectangle': [
    ['area', 'M8.5 3 21 14l-5.5 7L3 10z'],
    ['line', 'M8.5 3 21 14l-5.5 7L3 10z'],
  ],
  circle: [
    ['area', 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0'],
    ['line', 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0'],
  ],
  ellipse: [
    ['area', 'M2.5 12a9.5 6 0 1 0 19 0a9.5 6 0 1 0-19 0'],
    ['line', 'M2.5 12a9.5 6 0 1 0 19 0a9.5 6 0 1 0-19 0'],
  ],
  'path:triangle': [
    ['area', 'M12 4 21 19.5H3z'],
    ['line', 'M12 4 21 19.5H3z'],
  ],
  'path:diamond': [
    ['area', 'M12 3l8 9-8 9-8-9z'],
    ['line', 'M12 3l8 9-8 9-8-9z'],
  ],
  'path:star': [
    [
      'area',
      'M12 2.8l2.8 5.9 6.4 0.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-0.8z',
    ],
    [
      'line',
      'M12 2.8l2.8 5.9 6.4 0.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-0.8z',
    ],
  ],
  'path:hexagon': [
    ['area', 'M7.5 4.2h9L21 12l-4.5 7.8h-9L3 12z'],
    ['line', 'M7.5 4.2h9L21 12l-4.5 7.8h-9L3 12z'],
  ],
  arc: [
    ['line', 'M3.5 6c1 17 16 17 17 0'],
    [
      'solid',
      'M1.4 6a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M18.4 6a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0',
    ],
  ],
  polyline: [
    ['line', 'M3 18.5 8 8l5 6.5L21 5'],
    [
      'solid',
      'M0.9 18.5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M5.9 8a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M10.9 14.5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0M18.9 5a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0',
    ],
  ],
  text: [['line', 'M5 7.5V5h14v2.5M12 5v14M9.5 19h5']],
  callout: [
    [
      'area',
      'M5.5 3.5h13a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5H8L3 21V6a2.5 2.5 0 0 1 2.5-2.5z',
    ],
    [
      'line',
      'M5.5 3.5h13a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5H8L3 21V6a2.5 2.5 0 0 1 2.5-2.5z',
    ],
  ],
  arrow: [['line', 'M4 20 19.5 4.5M9.5 4.5h10v10']],
  brush: [['line', 'M2.5 15c3-9 7-9 6.5-3s2.5 7 5 1 5.5-5 7.5-1.5']],
  highlighter: [
    ['wide', 'M4 15.5c4-3 5 2 8.5-1s4.5-3 7.5-3'],
    ['line', 'M4 15.5c4-3 5 2 8.5-1s4.5-3 7.5-3'],
  ],
  'long-position': [
    ['up', 'M3 3.5h18v9H3z'],
    ['down', 'M3 12.5h18v7H3z'],
    ['line', 'M3 12.5h18'],
  ],
  'short-position': [
    ['down', 'M3 4.5h18v7H3z'],
    ['up', 'M3 11.5h18v9H3z'],
    ['line', 'M3 11.5h18'],
  ],
  forecast: [
    ['line', 'M2.5 14l3-4 3 3.5 3-4.5'],
    ['dotted', 'M11.5 9 20.5 4'],
    ['line', 'M16.5 3h4.7v4.7'],
  ],
  'anchored-vwap': [
    ['solid', 'M1.4 18a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0'],
    ['line', 'M4 18c3-6 6-2 9-6s4-5 8.5-5.5'],
    ['faint', 'M8 5.5v8M13 3v6M18 9v8'],
  ],
  measure: [
    ['area', 'M5 3.5h14v17H5z'],
    ['line', 'M5 3.5h14M5 20.5h14M12 17V7M8.8 10 12 6.8 15.2 10'],
  ],
  'date-range': [
    ['area', 'M4 3.5h16v17H4z'],
    ['line', 'M4 3.5v17M20 3.5v17M7.5 12h9M13.8 9.2 16.6 12l-2.8 2.8'],
  ],
  'price-date-range': [
    ['area', 'M3.5 3.5h17v17h-17z'],
    [
      'line',
      'M5 3.5h14a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5h-14a1.5 1.5 0 0 1-1.5-1.5v-14a1.5 1.5 0 0 1 1.5-1.5zM8 16V8M5.8 10 8 7.8 10.2 10M12 16.2h5M15.3 14.2l2 2-2 2',
    ],
  ],
}

const PAINT: Record<Part, React.SVGProps<SVGPathElement>> = {
  line: {},
  faint: { strokeOpacity: 0.5 },
  dotted: { strokeDasharray: '.1 3.6' },
  wide: { strokeWidth: 7, strokeOpacity: 0.45 },
  solid: { fill: 'currentColor', stroke: 'none' },
  area: { fill: 'currentColor', fillOpacity: 0.28, stroke: 'none' },
  up: { fill: 'var(--up)', fillOpacity: 0.55, stroke: 'none' },
  down: { fill: 'var(--down)', fillOpacity: 0.5, stroke: 'none' },
}

/** `name` is the key of a tool. One that nobody has drawn yet gets the line. */
export function ToolGlyph({
  name,
  size = 20,
  strokeWidth = 1.75,
  className,
}: {
  name: string
  size?: number
  strokeWidth?: number
  className?: string
}) {
  const parts = GLYPHS[name] ?? GLYPHS.line
  return (
    <svg
      aria-hidden
      className={className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={strokeWidth}
      viewBox="0 0 24 24"
      width={size}
    >
      {parts.map(([part, d], index) => (
        <path key={index} d={d} {...PAINT[part]} />
      ))}
    </svg>
  )
}

/** For the test that every tool has one of its own. */
export const DRAWN_TOOLS: ReadonlyArray<string> = Object.keys(GLYPHS)
