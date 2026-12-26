// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Dresses what Markdown writes in the design system's classes, at build time.
// The articles stay plain Markdown, which is also what /llms-full.txt serves.
import { hue } from '@pairlens/design-system/classes'
import { defineHastPlugin } from 'satteri'
import { PLUGINS, linkTo } from '../components/plugins/catalog'
import type { Element, ElementContent } from 'hast'
import type { Field } from '@pairlens/design-system/classes'

/** The colours of a page's numbered steps and of its table of contents. */
export const SECTION_HUES: ReadonlyArray<Field> = [
  'cyan',
  'gold',
  'green',
  'magenta',
  'iris',
  'orange',
]
export const sectionHue = (index: number): Field =>
  SECTION_HUES[index % SECTION_HUES.length]

/** "## 2. Find a market" is step 2 of something that happens in order. */
const STEP = /^(\d+)\.\s+/
/** "## Optional: run it from source" is for the command line. */
const OPTIONAL = /^Optional:\s/

export const withoutStep = (heading: string): string =>
  heading.replace(STEP, '')

/** The copy button sits over the end of the first two lines. This many letters
 * fit next to it. */
const BESIDE_COPY = 64

const element = (
  tagName: string,
  properties: Element['properties'],
  children: Array<ElementContent> = [],
): Element => ({ type: 'element', tagName, properties, children })

export const docsHast = defineHastPlugin({
  name: 'docs-look',
  element: [
    {
      // A plugin's page opens in its own colour (scripts/page-turn.ts).
      filter: ['a'],
      visit(node, ctx) {
        const plugin = PLUGINS.find(
          (it) => linkTo(it).href === node.properties.href,
        )
        if (!plugin) return
        const link = linkTo(plugin)
        ctx.setProperty(node, 'dataPage', link['data-page'])
        ctx.setProperty(node, 'dataPageOn', link['data-page-on'])
      },
    },
    {
      filter: ['h2'],
      visit(node, ctx) {
        const [first, ...rest] = node.children
        if (first?.type !== 'text') return
        const step = STEP.exec(first.value)
        if (!step && !OPTIONAL.test(first.value)) return

        const number = step ? Number(step[1]) : 0
        ctx.setProperty(node, 'className', [
          'pds-step',
          hue(step ? sectionHue(number - 1) : 'orange'),
        ])
        ctx.setField(node, 'children', [
          // Drawn by the stylesheet, so the heading's text, its id and its name
          // for a screen reader stay the ones in the file.
          element('span', {
            className: ['docs-mark', 'pds-step-number'],
            ariaHidden: 'true',
            dataMark: step ? step[1] : '$',
          }),
          ...(step
            ? [
                element('span', { className: ['sr-only'] }, [
                  { type: 'text', value: step[0] },
                ]),
              ]
            : []),
          element('span', {}, [
            { type: 'text', value: withoutStep(first.value) },
            ...rest,
          ]),
        ])
      },
    },
    {
      // The same markup as the package's `CodeBlock`.
      filter: ['pre'],
      visit(node, ctx) {
        const covered = ctx
          .textContent(node)
          .split('\n', 2)
          .some((line) => line.length > BESIDE_COPY)
        ctx.wrapNode(
          node,
          element(
            'figure',
            {
              className: covered
                ? ['pds-code', 'docs-code-under']
                : ['pds-code'],
              dataPds: 'copy',
            },
            [
              element(
                'button',
                {
                  type: 'button',
                  className: ['pds-copy'],
                  dataDone: 'Copied',
                  ariaLive: 'polite',
                },
                [{ type: 'text', value: 'Copy' }],
              ),
            ],
          ),
        )
      },
    },
    {
      // A wide table scrolls inside its own box on a phone.
      filter: ['table'],
      visit(node, ctx) {
        ctx.wrapNode(node, element('div', { className: ['docs-table'] }))
      },
    },
  ],
})
